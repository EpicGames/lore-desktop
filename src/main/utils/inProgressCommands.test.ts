// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  clearInProgressCommands,
  getInProgressCommands,
  recordCommandEvents,
  REPLAY_BUFFERED_COMMANDS_MAX,
  REPLAY_EVENTS_PER_COMMAND,
  REPLAY_EVENTS_TOTAL,
  REPLAY_MAX_EVENT_TEXT,
  REPLAY_TRIM_CHUNK,
  trackCommandEnd,
  trackCommandStart,
} from "./inProgressCommands";

import type { LoreEvent } from "@lore-vcs/sdk/types/events";
import type { InvokeArguments } from "@shared/invoke";

function makeArgs(commandId: string, call = "branchSwitch"): InvokeArguments {
  return {
    commandId,
    loreLibCall: call as InvokeArguments["loreLibCall"],
    loreLibArgs: {},
    repositoryPath: "/repo",
  };
}

function makeEvent(tag: string): LoreEvent {
  return { tag, data: {} } as unknown as LoreEvent;
}

function makeEvents(count: number, prefix = "e"): LoreEvent[] {
  return Array.from({ length: count }, (_, i) => makeEvent(`${prefix}-${i}`));
}

// Mirrors the module's own threshold: a command trims back to its cap only
// once its tail has run this far past it.
function trimAtFor(cap: number): number {
  return cap + Math.min(REPLAY_TRIM_CHUNK, cap);
}

function tagsOf(commandId: string): string[] {
  const command = getInProgressCommands().find(
    (c) => c.args.commandId === commandId
  );
  return (command?.events ?? []).map((e) => (e as { tag: string }).tag);
}

// Every retained event appears in exactly one command's replay payload (a
// retained opening included), so this is the module's global counter.
function totalRetained(): number {
  return getInProgressCommands().reduce(
    (sum, command) => sum + command.events.length,
    0
  );
}

// Fills the global budget to exactly REPLAY_EVENTS_TOTAL. Each command pushes
// its cap, which is below the trim threshold, so every one of them retains
// exactly what it pushed until the budget runs out mid-command.
function saturateBudget(): string[] {
  const perCommand = REPLAY_EVENTS_PER_COMMAND;
  const count = Math.ceil(REPLAY_EVENTS_TOTAL / perCommand) + 2;
  const commandIds: string[] = [];
  for (let i = 0; i < count; i++) {
    const commandId = `fill-${i}`;
    commandIds.push(commandId);
    trackCommandStart(makeArgs(commandId, "branchSwitch"));
    recordCommandEvents(commandId, makeEvents(perCommand, commandId));
  }
  return commandIds;
}

describe("inProgressCommands", () => {
  beforeEach(() => {
    clearInProgressCommands();
  });

  it("returns empty array when no commands are tracked", () => {
    expect(getInProgressCommands()).toEqual([]);
  });

  it("tracks a started command", () => {
    trackCommandStart(makeArgs("cmd-1"));

    const result = getInProgressCommands();
    expect(result).toHaveLength(1);
    expect(result[0].args.commandId).toBe("cmd-1");
    expect(result[0].createdAt).toBeTruthy();
  });

  it("removes a command on end", () => {
    trackCommandStart(makeArgs("cmd-1"));
    trackCommandStart(makeArgs("cmd-2"));

    trackCommandEnd("cmd-1");

    const result = getInProgressCommands();
    expect(result).toHaveLength(1);
    expect(result[0].args.commandId).toBe("cmd-2");
  });

  it("handles ending a non-existent command gracefully", () => {
    trackCommandEnd("non-existent");
    expect(getInProgressCommands()).toEqual([]);
  });

  it("tracks multiple commands simultaneously", () => {
    trackCommandStart(makeArgs("cmd-1", "branchList"));
    trackCommandStart(makeArgs("cmd-2", "fileStage"));
    trackCommandStart(makeArgs("cmd-3", "repositoryStatus"));

    expect(getInProgressCommands()).toHaveLength(3);
  });

  it("clearInProgressCommands wipes all entries", () => {
    trackCommandStart(makeArgs("cmd-1"));
    trackCommandStart(makeArgs("cmd-2"));

    clearInProgressCommands();

    expect(getInProgressCommands()).toEqual([]);
  });

  it("stores createdAt as an ISO string", () => {
    const before = new Date().toISOString();
    trackCommandStart(makeArgs("cmd-1"));
    const after = new Date().toISOString();

    const result = getInProgressCommands();
    expect(result[0].createdAt >= before).toBe(true);
    expect(result[0].createdAt <= after).toBe(true);
  });

  it("starts a tracked command with no events", () => {
    trackCommandStart(makeArgs("cmd-1"));

    expect(getInProgressCommands()[0].events).toEqual([]);
  });

  // Two commands started in the same tick share a createdAt, so start order has
  // to come from the counter.
  it("orders same-millisecond starts by an increasing startSeq", () => {
    trackCommandStart(makeArgs("cmd-1"));
    trackCommandStart(makeArgs("cmd-2"));

    const [first, second] = getInProgressCommands();
    expect(second.startSeq).toBe(first.startSeq + 1);
  });

  it("keeps startSeq increasing across a clear", () => {
    trackCommandStart(makeArgs("cmd-1"));
    const before = getInProgressCommands()[0].startSeq;

    clearInProgressCommands();
    trackCommandStart(makeArgs("cmd-2"));

    expect(getInProgressCommands()[0].startSeq).toBeGreaterThan(before);
  });
});

// The ticket's core behaviour: events that streamed while the console was
// collapsed must be there for the expand replay to carry.
describe("inProgressCommands — replay buffer", () => {
  beforeEach(() => {
    clearInProgressCommands();
  });

  it("records events against the running command", () => {
    trackCommandStart(makeArgs("cmd-1", "branchSwitch"));

    recordCommandEvents("cmd-1", [makeEvent("begin"), makeEvent("progress")]);
    recordCommandEvents("cmd-1", [makeEvent("complete")]);

    expect(tagsOf("cmd-1")).toEqual(["begin", "progress", "complete"]);
    expect(totalRetained()).toBe(3);
  });

  it("keeps each command's events separate", () => {
    trackCommandStart(makeArgs("cmd-1", "branchSwitch"));
    trackCommandStart(makeArgs("cmd-2", "fileStage"));

    recordCommandEvents("cmd-1", [makeEvent("switching")]);
    recordCommandEvents("cmd-2", [makeEvent("staging")]);

    expect(tagsOf("cmd-1")).toEqual(["switching"]);
    expect(tagsOf("cmd-2")).toEqual(["staging"]);
  });

  it("ignores events for a command that already ended", () => {
    trackCommandStart(makeArgs("cmd-1", "branchSwitch"));
    trackCommandEnd("cmd-1");

    recordCommandEvents("cmd-1", [makeEvent("late")]);

    expect(getInProgressCommands()).toEqual([]);
  });

  it("ignores events for an untracked command", () => {
    recordCommandEvents("never-started", [makeEvent("orphan")]);

    expect(getInProgressCommands()).toEqual([]);
  });

  it("drops a command's events on end", () => {
    trackCommandStart(makeArgs("cmd-1", "branchSwitch"));
    recordCommandEvents("cmd-1", makeEvents(10));

    trackCommandEnd("cmd-1");
    trackCommandStart(makeArgs("cmd-1", "branchSwitch"));

    expect(tagsOf("cmd-1")).toEqual([]);
    expect(totalRetained()).toBe(0);
  });

  it("drops every command's events on clear", () => {
    trackCommandStart(makeArgs("cmd-1", "branchSwitch"));
    recordCommandEvents("cmd-1", makeEvents(10));

    clearInProgressCommands();
    trackCommandStart(makeArgs("cmd-1", "branchSwitch"));

    expect(tagsOf("cmd-1")).toEqual([]);
    expect(totalRetained()).toBe(0);
  });

  // Restarting an id is pathological (ids are ULIDs), but the counter must not
  // keep charging for the tail the replaced entry held.
  it("replaces an active command id's tail with only the new events", () => {
    trackCommandStart(makeArgs("cmd-1", "branchSwitch"));
    recordCommandEvents("cmd-1", makeEvents(50, "old"));

    trackCommandStart(makeArgs("cmd-1", "branchSwitch"));
    recordCommandEvents("cmd-1", makeEvents(3, "new"));

    expect(tagsOf("cmd-1")).toEqual(["new-0", "new-1", "new-2"]);
    expect(totalRetained()).toBe(3);
  });

  it("keeps the most recent events plus the opening one past the cap", () => {
    trackCommandStart(makeArgs("cmd-1", "branchSwitch"));
    // One past the trim threshold trims back to the cap exactly, so the
    // retained count is the cap plus the separately held opening.
    const pushed = trimAtFor(REPLAY_EVENTS_PER_COMMAND) + 1;

    recordCommandEvents("cmd-1", makeEvents(pushed));

    const tags = tagsOf("cmd-1");
    expect(tags).toHaveLength(REPLAY_EVENTS_PER_COMMAND + 1);
    // The header the row needs, then the newest tail — never the middle.
    expect(tags[0]).toBe("e-0");
    expect(tags[1]).toBe(`e-${pushed - REPLAY_EVENTS_PER_COMMAND}`);
    expect(tags[tags.length - 1]).toBe(`e-${pushed - 1}`);
    expect(totalRetained()).toBe(REPLAY_EVENTS_PER_COMMAND + 1);
  });

  it("buffers no high-volume read, so a graph walk fan-out cannot starve a later switch", () => {
    const walks = REPLAY_BUFFERED_COMMANDS_MAX * 5;
    for (let i = 0; i < walks; i++) {
      trackCommandStart(makeArgs(`walk-${i}`, "revisionHistory"));
      recordCommandEvents(`walk-${i}`, makeEvents(REPLAY_EVENTS_PER_COMMAND));
    }
    trackCommandStart(makeArgs("list", "branchList"));
    recordCommandEvents("list", makeEvents(5));

    trackCommandStart(makeArgs("switch", "branchSwitch"));
    recordCommandEvents("switch", makeEvents(3, "s"));

    expect(tagsOf("walk-0")).toEqual([]);
    expect(tagsOf("list")).toEqual([]);
    expect(tagsOf("switch")).toEqual(["s-0", "s-1", "s-2"]);
    expect(totalRetained()).toBe(3);
    expect(getInProgressCommands()).toHaveLength(walks + 2);
  });

  it("skips events whose text payload is oversized", () => {
    trackCommandStart(makeArgs("cmd-1", "branchSwitch"));
    const long = "x".repeat(REPLAY_MAX_EVENT_TEXT + 1);

    recordCommandEvents("cmd-1", [
      makeEvent("kept-1"),
      { tag: "huge-log", data: { message: long } } as unknown as LoreEvent,
      { tag: "huge-err", data: { errorInner: long } } as unknown as LoreEvent,
      makeEvent("kept-2"),
    ]);

    expect(tagsOf("cmd-1")).toEqual(["kept-1", "kept-2"]);
    expect(totalRetained()).toBe(2);
  });

  it("keeps an event whose text is at the size limit", () => {
    trackCommandStart(makeArgs("cmd-1", "branchSwitch"));

    recordCommandEvents("cmd-1", [
      {
        tag: "at-limit",
        data: { message: "x".repeat(REPLAY_MAX_EVENT_TEXT) },
      } as unknown as LoreEvent,
    ]);

    expect(tagsOf("cmd-1")).toEqual(["at-limit"]);
  });

  it("buffers for only the first REPLAY_BUFFERED_COMMANDS_MAX commands", () => {
    const extra = 10;
    const perCommand = 10;
    for (let i = 0; i < REPLAY_BUFFERED_COMMANDS_MAX + extra; i++) {
      trackCommandStart(makeArgs(`cmd-${i}`, "branchSwitch"));
    }
    for (let i = 0; i < REPLAY_BUFFERED_COMMANDS_MAX + extra; i++) {
      recordCommandEvents(`cmd-${i}`, makeEvents(perCommand, `cmd-${i}`));
    }

    // Every command is still listed for the replay; only the first MAX buffer.
    expect(getInProgressCommands()).toHaveLength(
      REPLAY_BUFFERED_COMMANDS_MAX + extra
    );
    for (let i = 0; i < REPLAY_BUFFERED_COMMANDS_MAX; i++) {
      expect(tagsOf(`cmd-${i}`)).toHaveLength(perCommand);
    }
    for (
      let i = REPLAY_BUFFERED_COMMANDS_MAX;
      i < REPLAY_BUFFERED_COMMANDS_MAX + extra;
      i++
    ) {
      expect(tagsOf(`cmd-${i}`)).toEqual([]);
    }
    expect(totalRetained()).toBe(REPLAY_BUFFERED_COMMANDS_MAX * perCommand);
  });

  it("frees a buffering slot when a command ends", () => {
    for (let i = 0; i < REPLAY_BUFFERED_COMMANDS_MAX; i++) {
      trackCommandStart(makeArgs(`cmd-${i}`, "branchSwitch"));
    }
    trackCommandStart(makeArgs("shut-out", "branchSwitch"));
    recordCommandEvents("shut-out", makeEvents(1, "shut-out"));
    expect(tagsOf("shut-out")).toEqual([]);

    trackCommandEnd("cmd-0");
    trackCommandStart(makeArgs("admitted", "branchSwitch"));
    recordCommandEvents("admitted", makeEvents(2, "admitted"));

    expect(tagsOf("admitted")).toEqual(["admitted-0", "admitted-1"]);
    expect(totalRetained()).toBe(2);
  });

  it("retains exactly the global budget and no more", () => {
    const commandIds = saturateBudget();

    expect(totalRetained()).toBe(REPLAY_EVENTS_TOTAL);
    // The commands the budget ran out on retain nothing at all.
    const starved = commandIds.filter((id) => tagsOf(id).length === 0);
    expect(starved).toHaveLength(2);
  });

  it("retains nothing for a command that starts with the budget exhausted", () => {
    saturateBudget();

    trackCommandStart(makeArgs("switch", "branchSwitch"));
    recordCommandEvents("switch", makeEvents(5, "switch"));

    // No opening-event exemption: an exhausted budget retains nothing.
    expect(tagsOf("switch")).toEqual([]);
    expect(totalRetained()).toBe(REPLAY_EVENTS_TOTAL);
  });

  // A trimmed command holds its opening outside the tail. That event has to
  // cost one against the budget, or the total overshoots by one per command.
  it("counts a retained opening against the global budget", () => {
    trackCommandStart(makeArgs("trimmed", "branchSwitch"));
    recordCommandEvents(
      "trimmed",
      makeEvents(trimAtFor(REPLAY_EVENTS_PER_COMMAND) + 1)
    );
    expect(tagsOf("trimmed")).toHaveLength(REPLAY_EVENTS_PER_COMMAND + 1);

    for (let i = 0; i < 10; i++) {
      trackCommandStart(makeArgs(`fill-${i}`, "branchSwitch"));
      recordCommandEvents(
        `fill-${i}`,
        makeEvents(REPLAY_EVENTS_PER_COMMAND, `fill-${i}`)
      );
    }

    expect(totalRetained()).toBe(REPLAY_EVENTS_TOTAL);
  });

  it("lets a still-running command buffer again once another ends", () => {
    const commandIds = saturateBudget();

    trackCommandStart(makeArgs("late", "branchSwitch"));
    recordCommandEvents("late", makeEvents(5, "late-a"));
    expect(tagsOf("late")).toEqual([]);

    trackCommandEnd(commandIds[0]);
    recordCommandEvents("late", makeEvents(2, "late-b"));

    expect(tagsOf("late")).toEqual(["late-b-0", "late-b-1"]);
    expect(totalRetained()).toBe(
      REPLAY_EVENTS_TOTAL - REPLAY_EVENTS_PER_COMMAND + 2
    );
  });
});
