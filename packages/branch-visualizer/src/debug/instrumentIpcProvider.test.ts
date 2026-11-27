// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreBranchLocation, LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import {
  clearCapturedLogs,
  getCapturedLogs,
  startConsoleCapture,
  stopConsoleCapture,
} from "./captureConsole";
import { clearEventHistory, getEventHistory } from "./eventHistory";
import { instrumentIpcProvider } from "./instrumentIpcProvider";
import { branchListRequested } from "../state/actions/branchList";
import { setProgressiveLoadStatus } from "../state/slices/revisionsSlice";
import { createStoreWithIpcProvider } from "../state/store";
import { LoreCommands } from "../types/loreCommandsTypes";

import type { IIpcProvider, IpcCallbackPayload } from "../types/types";

const createFakeIpcProvider = () => {
  const listeners: ((payload: IpcCallbackPayload) => void)[] = [];
  const sendCalls: { commandId: string; commandName: string }[] = [];
  const provider: IIpcProvider = {
    send(commandId, commandName) {
      sendCalls.push({ commandId, commandName });
    },
    on(cb) {
      listeners.push(cb);
    },
  };
  const emitLore = (commandId: string, tag: LoreEventTag, data: unknown) => {
    const payload = {
      commandName: "lore:event",
      commandId,
      event: { tag, data },
    } as IpcCallbackPayload;
    for (const listener of listeners) listener(payload);
  };
  const emitPlatform = (event: string) => {
    const payload = {
      commandName: "platform:event",
      commandId: "editor",
      event,
    } as IpcCallbackPayload;
    for (const listener of listeners) listener(payload);
  };
  return { provider, sendCalls, emitLore, emitPlatform };
};

describe("debug dump event history through the real store", () => {
  let ipc: ReturnType<typeof createFakeIpcProvider>;
  let store: ReturnType<typeof createStoreWithIpcProvider>;
  afterAll(() => {
    stopConsoleCapture();
  });

  beforeEach(() => {
    stopConsoleCapture();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    startConsoleCapture();
    clearEventHistory();
    clearCapturedLogs();
    ipc = createFakeIpcProvider();
    store = createStoreWithIpcProvider(ipc.provider);
  });

  it("records dispatched actions", () => {
    store.dispatch(branchListRequested());
    expect(getEventHistory().recentActions.map((a) => a.type)).toContain(
      branchListRequested.type
    );
  });

  it("starts a fresh history when a new store wraps a provider", () => {
    ipc.emitLore("cmd", LoreEventTag.BRANCH_LIST_END, {});
    store.dispatch(branchListRequested());
    expect(getEventHistory().recentEvents).toHaveLength(1);

    createStoreWithIpcProvider(createFakeIpcProvider().provider);

    expect(getEventHistory()).toEqual({
      recentEvents: [],
      recentActions: [],
      pendingRequests: [],
    });
  });

  it("keeps at most 100 unanswered commands, dropping the oldest", () => {
    const wrapped = instrumentIpcProvider(createFakeIpcProvider().provider);
    for (let i = 0; i < 105; i += 1) {
      wrapped.send(`cmd-${i}`, LoreCommands.BRANCH_INFO, {});
    }
    const pending = getEventHistory().pendingRequests.map((p) => p.id);
    expect(pending).toHaveLength(100);
    expect(pending[0]).toBe("cmd-5");
    expect(pending[99]).toBe("cmd-104");
  });

  it("does not record progressive load status flips", () => {
    store.dispatch(setProgressiveLoadStatus("loading"));
    store.dispatch(setProgressiveLoadStatus("idle"));
    expect(getEventHistory().recentActions).toEqual([]);
  });

  it("tracks a Lore command as pending until its COMPLETE", () => {
    store.dispatch(branchListRequested({ remoteBranchesEnabled: false }));
    const { commandId } = ipc.sendCalls.find(
      (c) => c.commandName === LoreCommands.BRANCH_LIST
    )!;
    expect(getEventHistory().pendingRequests).toEqual([
      expect.objectContaining({
        id: commandId,
        type: LoreCommands.BRANCH_LIST,
      }),
    ]);

    ipc.emitLore(commandId, LoreEventTag.COMPLETE, {});
    expect(getEventHistory().pendingRequests).toEqual([]);
  });

  it("records Lore events by tag name and skips revision stream entries", () => {
    ipc.emitLore("cmd", LoreEventTag.BRANCH_LIST_END, {
      location: LoreBranchLocation.LOCAL,
    });
    ipc.emitLore("cmd", LoreEventTag.REVISION_HISTORY_ENTRY, { revision: "r" });
    ipc.emitLore("cmd", LoreEventTag.METADATA, { key: "message" });

    expect(getEventHistory().recentEvents).toEqual([
      {
        timestamp: expect.any(String),
        type: "lore:BRANCH_LIST_END",
        payload: {
          commandId: "cmd",
          data: { location: LoreBranchLocation.LOCAL },
        },
      },
    ]);
  });

  it("records a platform event's raw string under its tag name", () => {
    const raw = JSON.stringify({
      tagName: "branchCommitted",
      data: { branchId: "b", revisionId: "r" },
    });
    ipc.emitPlatform(raw);
    expect(getEventHistory().recentEvents).toEqual([
      expect.objectContaining({
        type: "platform:branchCommitted",
        payload: raw,
      }),
    ]);
  });

  it("keeps a rejected platform payload verbatim and captures the parser warning", () => {
    const raw = JSON.stringify({
      tagName: "branchCommitted",
      data: { branchId: "b" },
    });
    ipc.emitPlatform(raw);
    ipc.emitPlatform("not json {");

    expect(
      getEventHistory().recentEvents.map((e) => [e.type, e.payload])
    ).toEqual([
      ["platform:branchCommitted", raw],
      ["platform:unparsed", "not json {"],
    ]);
    expect(getCapturedLogs().warnings.map((w) => w.message)).toEqual([
      expect.stringContaining("Failed to parse platform event"),
      expect.stringContaining("Failed to parse platform event"),
    ]);
  });
});
