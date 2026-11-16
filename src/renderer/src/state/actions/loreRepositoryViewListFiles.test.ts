// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { loreRepositoryViewListFiles } from "./loreRepositoryViewListFiles";

import type { AwaitLoreInvokeOptions } from "@renderer/utils/awaitLoreInvoke";

const REPOSITORY_PATH = "/repos/fortnite";
const REPOSITORY_ID = "repo-1";
const REVISION = "rev-1";

const awaitLoreInvokeMock = vi.fn();

vi.mock("@renderer/utils/awaitLoreInvoke", () => ({
  awaitLoreInvoke: (options: AwaitLoreInvokeOptions<unknown>) =>
    awaitLoreInvokeMock(options),
}));

type Child = { name: string; kind: number };

// byParentNodeId[0] is the tree root's children; other keys are keyed by the
// nodeId assigned (sequentially, starting at 100) to each root child.
function mockSequence(byParentNodeId: Record<number, Child[]>) {
  awaitLoreInvokeMock.mockImplementation(
    async (options: AwaitLoreInvokeOptions<unknown>) => {
      const { loreLibCall, loreLibArgs } = options.args;
      if (loreLibCall === "storageOpen") {
        options.onEvent?.({
          tag: LoreEventTag.STORAGE_OPENED,
          data: { handleId: 11 },
        } as never);
      } else if (loreLibCall === "revisionTreeLoad") {
        options.onEvent?.({
          tag: LoreEventTag.REVISION_TREE_LOADED,
          data: { handleId: 22 },
        } as never);
      } else if (loreLibCall === "revisionTreeListChildren") {
        const parentNodeId = (loreLibArgs as { parentNodeId: number })
          .parentNodeId;
        const children = byParentNodeId[parentNodeId] ?? [];
        children.forEach((child, i) => {
          options.onEvent?.({
            tag: LoreEventTag.REVISION_TREE_CHILD,
            data: {
              id: 0,
              nodeId: 100 * (parentNodeId + 1) + i,
              name: child.name,
              parentId: parentNodeId,
              kind: child.kind,
              stagedAction: 0,
              mode: 0,
              size: 10 + i,
            },
          } as never);
        });
      }
      return { status: 0 };
    }
  );
}

beforeEach(() => {
  awaitLoreInvokeMock.mockReset();
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("loreRepositoryViewListFiles", () => {
  it("returns no files when there is no LoreViews folder", async () => {
    mockSequence({
      0: [
        { name: "Engine", kind: 0 },
        { name: "README.md", kind: 1 },
      ],
    });

    const action = await loreRepositoryViewListFiles({
      repositoryPath: REPOSITORY_PATH,
      repository: REPOSITORY_ID,
      revision: REVISION,
    })(vi.fn(), vi.fn(), undefined);

    expect(loreRepositoryViewListFiles.fulfilled.match(action)).toBe(true);
    if (!loreRepositoryViewListFiles.fulfilled.match(action)) return;
    expect(action.payload).toEqual([]);

    const calls = awaitLoreInvokeMock.mock.calls.map(
      ([options]: [AwaitLoreInvokeOptions<unknown>]) => options.args.loreLibCall
    );
    // Only the root listing — never descends into a folder that isn't there.
    expect(calls).toEqual([
      "storageOpen",
      "revisionTreeLoad",
      "revisionTreeListChildren",
      "revisionTreeClose",
      "storageClose",
    ]);
  });

  it("lists only .view files inside LoreViews, sorted, skipping subfolders and other extensions", async () => {
    // Root: Engine (dir, nodeId 100), LoreViews (dir, nodeId 101).
    mockSequence({
      0: [
        { name: "Engine", kind: 0 },
        { name: "LoreViews", kind: 0 },
      ],
      // LoreViews is the second root child -> nodeId 101.
      101: [
        { name: "zzz.view", kind: 1 },
        { name: "readme.txt", kind: 1 },
        { name: "aaa.view", kind: 1 },
        { name: "nested", kind: 0 },
      ],
    });

    const action = await loreRepositoryViewListFiles({
      repositoryPath: REPOSITORY_PATH,
      repository: REPOSITORY_ID,
      revision: REVISION,
    })(vi.fn(), vi.fn(), undefined);

    expect(loreRepositoryViewListFiles.fulfilled.match(action)).toBe(true);
    if (!loreRepositoryViewListFiles.fulfilled.match(action)) return;
    expect(action.payload).toEqual(["aaa.view", "zzz.view"]);
  });

  it("opens the store from the repository path alone when no remote is given", async () => {
    mockSequence({ 0: [] });

    await loreRepositoryViewListFiles({
      repositoryPath: REPOSITORY_PATH,
      repository: REPOSITORY_ID,
      revision: REVISION,
    })(vi.fn(), vi.fn(), undefined);

    const openCall = awaitLoreInvokeMock.mock.calls.find(
      ([options]: [AwaitLoreInvokeOptions<unknown>]) =>
        options.args.loreLibCall === "storageOpen"
    )?.[0] as AwaitLoreInvokeOptions<unknown>;
    expect(openCall.args.loreLibArgs).toEqual({
      repositoryPath: REPOSITORY_PATH,
    });
  });

  // A view-filtered clone may never have fetched LoreViews' bodies; without a
  // remote on the store, reading one fails with "Address not found".
  it("binds the store to the remote when a remoteUrl is given", async () => {
    mockSequence({ 0: [] });

    await loreRepositoryViewListFiles({
      repositoryPath: REPOSITORY_PATH,
      repository: REPOSITORY_ID,
      revision: REVISION,
      remoteUrl: "lores://lore.example.com",
    })(vi.fn(), vi.fn(), undefined);

    const openCall = awaitLoreInvokeMock.mock.calls.find(
      ([options]: [AwaitLoreInvokeOptions<unknown>]) =>
        options.args.loreLibCall === "storageOpen"
    )?.[0] as AwaitLoreInvokeOptions<unknown>;
    expect(openCall.args.loreLibArgs).toEqual({
      repositoryPath: REPOSITORY_PATH,
      hasRemoteConfig: true,
      remoteConfig: { remoteUrl: "lores://lore.example.com" },
    });
  });

  it("closes the opened handles even when listing fails", async () => {
    awaitLoreInvokeMock.mockImplementation(
      async (options: AwaitLoreInvokeOptions<unknown>) => {
        const { loreLibCall } = options.args;
        if (loreLibCall === "storageOpen") {
          options.onEvent?.({
            tag: LoreEventTag.STORAGE_OPENED,
            data: { handleId: 11 },
          } as never);
        } else if (loreLibCall === "revisionTreeLoad") {
          options.onEvent?.({
            tag: LoreEventTag.REVISION_TREE_LOADED,
            data: { handleId: 22 },
          } as never);
        } else if (loreLibCall === "revisionTreeListChildren") {
          throw new Error("boom");
        }
        return { status: 0 };
      }
    );

    const action = await loreRepositoryViewListFiles({
      repositoryPath: REPOSITORY_PATH,
      repository: REPOSITORY_ID,
      revision: REVISION,
    })(vi.fn(), vi.fn(), undefined);

    expect(loreRepositoryViewListFiles.rejected.match(action)).toBe(true);
    const calls = awaitLoreInvokeMock.mock.calls.map(
      ([options]: [AwaitLoreInvokeOptions<unknown>]) => options.args.loreLibCall
    );
    expect(calls).toEqual([
      "storageOpen",
      "revisionTreeLoad",
      "revisionTreeListChildren",
      "revisionTreeClose",
      "storageClose",
    ]);
  });
});
