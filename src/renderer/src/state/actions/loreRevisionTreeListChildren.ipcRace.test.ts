// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Real awaitLoreInvoke with mocked IPC, replies resolved before their domain events — proves resolveOnComplete closes the race loreRevisionTreeListChildren.test.ts can't see (it mocks awaitLoreInvoke away).

import { LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  loreRevisionTreeListChildren,
  resolveRepositoryRevision,
} from "./loreRevisionTreeListChildren";
import { subscribeToCommand } from "../../utils/loreEventDispatcher";

import type { LoreEvent } from "@lore-vcs/sdk/types/events";
import type { LoreEventHandler } from "@renderer/utils/loreEventDispatcher";

vi.mock("@renderer/utils/loreEventDispatcher", () => ({
  subscribeToCommand: vi.fn(),
}));

const REPOSITORY_PATH = "/repos/fortnite";
const REPOSITORY_ID = "repo-1";
const REVISION = "rev-1";

function makeLoreEvent(
  tag: LoreEventTag,
  data: Record<string, unknown> = {}
): LoreEvent {
  return { tag, data } as unknown as LoreEvent;
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe("loreRevisionTreeListChildren — IPC reply/stream race", () => {
  let mockLoreInvoke: ReturnType<typeof vi.fn>;
  let handlersByCommandId: Map<string, LoreEventHandler>;
  let calls: { commandId: string; loreLibCall: string }[];

  beforeEach(() => {
    vi.clearAllMocks();
    handlersByCommandId = new Map();
    calls = [];

    (
      subscribeToCommand as unknown as ReturnType<typeof vi.fn>
    ).mockImplementation((commandId: string, handler: LoreEventHandler) => {
      handlersByCommandId.set(commandId, handler);
      return () => handlersByCommandId.delete(commandId);
    });

    // Every reply resolves immediately, so it always "wins" the race against whatever the test emits after.
    mockLoreInvoke = vi.fn(
      (args: { commandId: string; loreLibCall: string }) => {
        calls.push({
          commandId: args.commandId,
          loreLibCall: args.loreLibCall,
        });
        return Promise.resolve({ status: 0 });
      }
    );
    window.api = {
      loreInvoke: mockLoreInvoke,
      loreCancel: vi.fn(),
    } as unknown as typeof window.api;
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  function emit(commandId: string, event: LoreEvent) {
    handlersByCommandId.get(commandId)?.(event, {
      commandId,
      metadata: undefined,
    });
  }

  it("resolveRepositoryRevision pins correctly though the reply resolves before the revision event", async () => {
    const promise = resolveRepositoryRevision(REPOSITORY_PATH);

    await flush();
    expect(calls).toHaveLength(1);
    const [{ commandId }] = calls;

    emit(
      commandId,
      makeLoreEvent(LoreEventTag.REPOSITORY_STATUS_REVISION, {
        repository: REPOSITORY_ID,
        revision: REVISION,
      })
    );
    emit(commandId, makeLoreEvent(LoreEventTag.COMPLETE, { status: 0 }));

    await expect(promise).resolves.toEqual({
      repository: REPOSITORY_ID,
      revision: REVISION,
    });
  });

  it("acquires both handles and lists children though every reply resolves before its domain event", async () => {
    const promise = loreRevisionTreeListChildren({
      repositoryPath: REPOSITORY_PATH,
      repository: REPOSITORY_ID,
      revision: REVISION,
    })(vi.fn(), vi.fn(), undefined);

    await flush();
    expect(calls).toHaveLength(1);
    expect(calls[0].loreLibCall).toBe("storageOpen");
    emit(
      calls[0].commandId,
      makeLoreEvent(LoreEventTag.STORAGE_OPENED, { handleId: 11 })
    );
    emit(
      calls[0].commandId,
      makeLoreEvent(LoreEventTag.COMPLETE, { status: 0 })
    );

    await flush();
    expect(calls).toHaveLength(2);
    expect(calls[1].loreLibCall).toBe("revisionTreeLoad");
    emit(
      calls[1].commandId,
      makeLoreEvent(LoreEventTag.REVISION_TREE_LOADED, { handleId: 22 })
    );
    emit(
      calls[1].commandId,
      makeLoreEvent(LoreEventTag.COMPLETE, { status: 0 })
    );

    await flush();
    expect(calls).toHaveLength(3);
    expect(calls[2].loreLibCall).toBe("revisionTreeListChildren");
    emit(
      calls[2].commandId,
      makeLoreEvent(LoreEventTag.REVISION_TREE_CHILD, {
        nodeId: 100,
        name: "docs",
        kind: 0,
        size: 10,
      })
    );
    emit(
      calls[2].commandId,
      makeLoreEvent(LoreEventTag.COMPLETE, { status: 0 })
    );

    const action = await promise;

    expect(loreRevisionTreeListChildren.fulfilled.match(action)).toBe(true);
    if (!loreRevisionTreeListChildren.fulfilled.match(action)) return;
    expect(action.payload).toEqual([
      { name: "docs", nodeId: 100, type: "directory", size: 10 },
    ]);

    // Cleanup still ran against the handles the race-prone calls acquired.
    const cleanupCalls = calls.slice(3).map((c) => c.loreLibCall);
    expect(cleanupCalls).toEqual(["revisionTreeClose", "storageClose"]);
  });
});
