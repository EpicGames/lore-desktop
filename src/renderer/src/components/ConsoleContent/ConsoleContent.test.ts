// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import config from "@shared/config";

import {
  applyInvokeWithEviction,
  seedFromReplay,
  selectReplayCommandId,
} from "./eventsLogUpdaters";

import type { EventsLogState } from "./ConsoleContent";
import type { LoreEvent } from "@lore-vcs/sdk/types/events";
import type { InProgressCommand } from "@shared/invoke";

describe("ConsoleContent eviction logic", () => {
  it("preserves events received before the invoke", () => {
    const events = [
      { tag: "complete", data: { status: 0 } },
      { tag: "complete", data: { status: 1 } },
    ] as unknown as EventsLogState["cmd"]["events"];
    const state: EventsLogState = {
      cmd: {
        commandName: "",
        createdAt: "2026-01-01T00:00:00.000Z",
        metadata: undefined,
        inProgress: true,
        events,
      },
    };

    const updated = applyInvokeWithEviction(
      state,
      "cmd",
      "fileStage",
      undefined
    );

    expect(updated.cmd.commandName).toBe("fileStage");
    expect(updated.cmd.events).toEqual(events);
    expect(updated.cmd.createdAt).toBe(state.cmd.createdAt);
  });

  it("keeps entries when under the cap", () => {
    let state: EventsLogState = {};
    for (let i = 0; i < 50; i++) {
      state = applyInvokeWithEviction(
        state,
        `cmd-${i}`,
        "branchList",
        undefined
      );
    }
    expect(Object.keys(state)).toHaveLength(50);
  });

  it("caps entries at consoleMaxCommands", () => {
    let state: EventsLogState = {};
    for (let i = 0; i < 250; i++) {
      state = applyInvokeWithEviction(
        state,
        `cmd-${i}`,
        "branchList",
        undefined
      );
    }
    expect(Object.keys(state)).toHaveLength(config.consoleMaxCommands);
  });

  it("evicts the oldest entries first", () => {
    let state: EventsLogState = {};
    for (let i = 0; i < 210; i++) {
      state = applyInvokeWithEviction(
        state,
        `cmd-${i}`,
        "branchList",
        undefined
      );
    }

    // First 10 should be evicted (cmd-0 through cmd-9)
    for (let i = 0; i < 10; i++) {
      expect(state[`cmd-${i}`]).toBeUndefined();
    }
    // cmd-10 onwards should still exist
    for (let i = 10; i < 210; i++) {
      expect(state[`cmd-${i}`]).toBeDefined();
    }
  });

  it("preserves new entry when at exactly the cap", () => {
    let state: EventsLogState = {};
    for (let i = 0; i < config.consoleMaxCommands; i++) {
      state = applyInvokeWithEviction(
        state,
        `cmd-${i}`,
        "branchList",
        undefined
      );
    }
    expect(Object.keys(state)).toHaveLength(config.consoleMaxCommands);

    // Adding one more should evict the oldest
    state = applyInvokeWithEviction(state, "new-cmd", "fileStage", undefined);
    expect(Object.keys(state)).toHaveLength(config.consoleMaxCommands);
    expect(state["cmd-0"]).toBeUndefined();
    expect(state["new-cmd"]).toBeDefined();
    expect(state["new-cmd"].commandName).toBe("fileStage");
  });
});

// One shared createdAt: main stamps it with millisecond resolution, so every
// selection case here is also the same-millisecond tie that startSeq breaks.
const CREATED_AT = "2026-01-01T00:00:00.000Z";

function makeReplayCommand(
  commandId: string,
  call: string,
  startSeq: number,
  events: LoreEvent[] = []
): InProgressCommand {
  return {
    args: {
      commandId,
      loreLibCall: call as InProgressCommand["args"]["loreLibCall"],
      loreLibArgs: {},
      repositoryPath: "/repo",
      metadata: { repositoryId: "repo-1" },
    },
    createdAt: CREATED_AT,
    startSeq,
    events,
  };
}

const switchEvents = [
  { tag: "BRANCH_SWITCH_BEGIN", data: {} },
  { tag: "BRANCH_SWITCH_PROGRESS", data: { done: 3 } },
] as unknown as LoreEvent[];

describe("ConsoleContent replay seeding", () => {
  it("gives a replayed command the events it already streamed", () => {
    const seeded = seedFromReplay([
      makeReplayCommand("cmd-1", "branchSwitch", 1, switchEvents),
    ]);

    expect(seeded["cmd-1"]).toEqual({
      commandName: "branchSwitch",
      createdAt: CREATED_AT,
      metadata: { repositoryId: "repo-1" },
      inProgress: true,
      events: switchEvents,
    });
  });

  it("seeds every replayed command", () => {
    const seeded = seedFromReplay([
      makeReplayCommand("cmd-1", "branchSwitch", 1),
      makeReplayCommand("cmd-2", "branchList", 2),
    ]);

    expect(Object.keys(seeded)).toEqual(["cmd-1", "cmd-2"]);
  });

  it("selects the newest write, not the oldest command in the payload", () => {
    const selected = selectReplayCommandId([
      makeReplayCommand("read-old", "branchList", 1),
      makeReplayCommand("switch", "branchSwitch", 2),
      makeReplayCommand("read-new", "repositoryStatus", 3),
    ]);

    expect(selected).toBe("switch");
  });

  it("selects the newest write when several are running", () => {
    const selected = selectReplayCommandId([
      makeReplayCommand("stage", "fileStage", 1),
      makeReplayCommand("switch", "branchSwitch", 2),
    ]);

    expect(selected).toBe("switch");
  });

  // Same createdAt for both: order has to come from startSeq, and the payload
  // order must not decide it either.
  it("breaks a same-millisecond tie by startSeq, not payload order", () => {
    const earlier = makeReplayCommand("earlier", "branchSwitch", 7);
    const later = makeReplayCommand("later", "fileStage", 8);

    expect(earlier.createdAt).toBe(later.createdAt);
    expect(selectReplayCommandId([earlier, later])).toBe("later");
    expect(selectReplayCommandId([later, earlier])).toBe("later");
  });

  it("falls back to the newest read when no write is running", () => {
    const selected = selectReplayCommandId([
      makeReplayCommand("list", "branchList", 1),
      makeReplayCommand("walk", "revisionHistory", 2),
    ]);

    expect(selected).toBe("walk");
  });

  it("selects nothing when nothing is running", () => {
    expect(selectReplayCommandId([])).toBe("");
  });
});
