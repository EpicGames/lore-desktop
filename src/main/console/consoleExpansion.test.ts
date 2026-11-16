// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { ipcEvent } from "@shared/ipcEvents";

import { applyConsoleExpansion } from "./consoleExpansion";
import {
  clearInProgressCommands,
  recordCommandEvents,
  trackCommandStart,
} from "../utils/inProgressCommands";

import type { LoreEvent } from "@lore-vcs/sdk/types/events";
import type { InProgressCommand, InvokeArguments } from "@shared/invoke";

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

type SendMock = ReturnType<typeof vi.fn>;

function replayedCommands(send: SendMock): InProgressCommand[] {
  return send.mock.calls[0][1] as InProgressCommand[];
}

function tagsOf(command: InProgressCommand): string[] {
  return command.events.map((e) => (e as { tag: string }).tag);
}

describe("applyConsoleExpansion", () => {
  let send: SendMock;

  beforeEach(() => {
    clearInProgressCommands();
    send = vi.fn();
  });

  it("replays the in-progress commands on collapse to expand", () => {
    trackCommandStart(makeArgs("cmd-1"));

    applyConsoleExpansion(false, true, send);

    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0]).toBe(ipcEvent.CONSOLE_REPLAY_IN_PROGRESS);
    expect(replayedCommands(send).map((c) => c.args.commandId)).toEqual([
      "cmd-1",
    ]);
  });

  // The reported bug: the switch streamed while the console was collapsed, so
  // the replay is the only way those events reach it.
  it("carries events recorded before the console was expanded", () => {
    trackCommandStart(makeArgs("cmd-1"));
    recordCommandEvents("cmd-1", [
      makeEvent("BRANCH_SWITCH_BEGIN"),
      makeEvent("BRANCH_SWITCH_PROGRESS"),
    ]);

    applyConsoleExpansion(false, true, send);

    expect(tagsOf(replayedCommands(send)[0])).toEqual([
      "BRANCH_SWITCH_BEGIN",
      "BRANCH_SWITCH_PROGRESS",
    ]);
  });

  it("replays an empty list when nothing is running", () => {
    applyConsoleExpansion(false, true, send);

    expect(send).toHaveBeenCalledWith(ipcEvent.CONSOLE_REPLAY_IN_PROGRESS, []);
  });

  it("resets the console on expand to collapse", () => {
    trackCommandStart(makeArgs("cmd-1"));

    applyConsoleExpansion(true, false, send);

    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(ipcEvent.CONSOLE_RESET);
  });

  it.each([
    ["stays collapsed", false, false],
    ["stays expanded", true, true],
  ])("sends nothing when the console %s", (_label, wasExpanded, isExpanded) => {
    trackCommandStart(makeArgs("cmd-1"));

    applyConsoleExpansion(wasExpanded, isExpanded, send);

    expect(send).not.toHaveBeenCalled();
  });
});
