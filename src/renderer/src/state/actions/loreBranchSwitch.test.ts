// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { loreBranchSwitch } from "./loreBranchSwitch";
import { subscribeToCommand } from "../../utils/loreEventDispatcher";

import type { LoreEventHandler } from "../../utils/loreEventDispatcher";
import type { RootState } from "../store";
import type { LoreEvent } from "@lore-vcs/sdk/types/events";

// ref 22009: loreBranchSwitch used to resolve on BRANCH_SWITCH_END, before the
// SDK's internal state-sync (which runs up to COMPLETE) finishes. Fulfilling
// early let refreshRepositoryStatusMiddleware fire a concurrent status read
// that raced the still-finalizing switch ("Address not found"). Assert the
// thunk only settles once COMPLETE arrives.
vi.mock("../../utils/loreEventDispatcher", () => ({
  subscribeToCommand: vi.fn(),
}));

function makeEvent(tag: LoreEventTag, data: Record<string, unknown> = {}) {
  return { tag, data } as unknown as LoreEvent;
}

function makeState(): RootState {
  return { repositories: { list: {} } } as unknown as RootState;
}

describe("loreBranchSwitch", () => {
  let capturedHandler: LoreEventHandler | undefined;
  let mockLoreInvoke: ReturnType<typeof vi.fn>;
  let originalApi: typeof window.api;

  function emit(event: LoreEvent) {
    capturedHandler?.(event, { commandId: "cmd-1", metadata: undefined });
  }

  beforeEach(() => {
    vi.clearAllMocks();
    capturedHandler = undefined;

    (
      subscribeToCommand as unknown as ReturnType<typeof vi.fn>
    ).mockImplementation((_commandId: string, handler: LoreEventHandler) => {
      capturedHandler = handler;
      return vi.fn();
    });

    mockLoreInvoke = vi.fn();
    originalApi = window.api;
    window.api = { loreInvoke: mockLoreInvoke } as unknown as typeof window.api;
  });

  afterEach(() => {
    window.api = originalApi;
  });

  it("does not settle on BRANCH_SWITCH_END alone", async () => {
    mockLoreInvoke.mockReturnValue(new Promise(() => {})); // never resolves on its own

    let settled = false;
    const promise = loreBranchSwitch({
      repositoryPath: "/repo",
      branch: "my-first-branch",
      repositoryId: "repo-1",
    })(vi.fn(), makeState, undefined).then((action) => {
      settled = true;
      return action;
    });

    emit(makeEvent(LoreEventTag.BRANCH_SWITCH_END));
    // Flush all pending microtasks (thunk pending -> payloadCreator ->
    // awaitLoreInvoke's internal .then chain) via a macrotask boundary.
    await new Promise((r) => setTimeout(r, 0));

    expect(settled).toBe(false);

    // Unstick the dangling invoke so the test doesn't hang.
    emit(makeEvent(LoreEventTag.COMPLETE, { status: 0 }));
    await promise;
  });

  it("settles only once COMPLETE arrives on the stream", async () => {
    mockLoreInvoke.mockReturnValue(new Promise(() => {}));

    const action = loreBranchSwitch({
      repositoryPath: "/repo",
      branch: "my-first-branch",
      repositoryId: "repo-1",
    })(vi.fn(), makeState, undefined);

    emit(makeEvent(LoreEventTag.BRANCH_SWITCH_END));
    emit(makeEvent(LoreEventTag.COMPLETE, { status: 0 }));

    const result = await action;
    expect(loreBranchSwitch.fulfilled.match(result)).toBe(true);
  });

  it("rejects when COMPLETE carries a non-zero status", async () => {
    // A failing COMPLETE must not resolve in-stream — the rejection comes from
    // the invoke reply, carrying the main process's error message.
    mockLoreInvoke.mockResolvedValue({
      status: 1,
      errorMessage: "Address not found",
    });

    const action = loreBranchSwitch({
      repositoryPath: "/repo",
      branch: "my-first-branch",
      repositoryId: "repo-1",
    })(vi.fn(), makeState, undefined);

    emit(makeEvent(LoreEventTag.BRANCH_SWITCH_END));
    emit(makeEvent(LoreEventTag.COMPLETE, { status: 1 }));

    const result = await action;
    if (!loreBranchSwitch.rejected.match(result)) {
      throw new Error("expected the thunk to reject");
    }
    expect(result.error.message).toBe("Address not found");
  });
});
