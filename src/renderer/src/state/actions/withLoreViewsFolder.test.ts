// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { withLoreViewsFolder } from "./withLoreViewsFolder";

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

const callsMade = () =>
  awaitLoreInvokeMock.mock.calls.map(
    ([options]: [AwaitLoreInvokeOptions<unknown>]) => options.args.loreLibCall
  );

beforeEach(() => {
  awaitLoreInvokeMock.mockReset();
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("withLoreViewsFolder", () => {
  it("passes the resolved LoreViews folder to the callback", async () => {
    mockSequence({
      0: [
        { name: "Engine", kind: 0 },
        { name: "LoreViews", kind: 0 },
      ],
    });

    const result = await withLoreViewsFolder(
      {
        repositoryPath: REPOSITORY_PATH,
        repository: REPOSITORY_ID,
        revision: REVISION,
      },
      async ({ viewsFolder }) => viewsFolder?.name
    );

    expect(result).toBe("LoreViews");
  });

  it("passes undefined when there is no LoreViews folder, without descending further", async () => {
    mockSequence({
      0: [{ name: "Engine", kind: 0 }],
    });

    const result = await withLoreViewsFolder(
      {
        repositoryPath: REPOSITORY_PATH,
        repository: REPOSITORY_ID,
        revision: REVISION,
      },
      async ({ viewsFolder }) => viewsFolder
    );

    expect(result).toBeUndefined();
    expect(callsMade()).toEqual([
      "storageOpen",
      "revisionTreeLoad",
      "revisionTreeListChildren",
      "revisionTreeClose",
      "storageClose",
    ]);
  });

  it("lets the callback list the LoreViews folder's own children via listChildren", async () => {
    mockSequence({
      0: [{ name: "LoreViews", kind: 0 }],
      // LoreViews is the only root child -> nodeId 100.
      100: [{ name: "a.view", kind: 1 }],
    });

    const result = await withLoreViewsFolder(
      {
        repositoryPath: REPOSITORY_PATH,
        repository: REPOSITORY_ID,
        revision: REVISION,
      },
      async ({ viewsFolder, listChildren }) => {
        if (!viewsFolder) return [];
        const children = await listChildren(viewsFolder.nodeId);
        return children.map((child) => String(child.name));
      }
    );

    expect(result).toEqual(["a.view"]);
  });

  it("passes storeHandleId through, for a caller that needs it (storageGet)", async () => {
    mockSequence({ 0: [] });

    const result = await withLoreViewsFolder(
      {
        repositoryPath: REPOSITORY_PATH,
        repository: REPOSITORY_ID,
        revision: REVISION,
      },
      async ({ storeHandleId }) => storeHandleId
    );

    expect(result).toBe(11);
  });

  it("closes both handles even when the callback throws", async () => {
    mockSequence({ 0: [] });

    await expect(
      withLoreViewsFolder(
        {
          repositoryPath: REPOSITORY_PATH,
          repository: REPOSITORY_ID,
          revision: REVISION,
        },
        async () => {
          throw new Error("callback boom");
        }
      )
    ).rejects.toThrow("callback boom");

    expect(callsMade()).toEqual([
      "storageOpen",
      "revisionTreeLoad",
      "revisionTreeListChildren",
      "revisionTreeClose",
      "storageClose",
    ]);
  });

  it("closes both handles even when the root listing itself fails", async () => {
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

    await expect(
      withLoreViewsFolder(
        {
          repositoryPath: REPOSITORY_PATH,
          repository: REPOSITORY_ID,
          revision: REVISION,
        },
        async () => "unreached"
      )
    ).rejects.toThrow();

    expect(callsMade()).toEqual([
      "storageOpen",
      "revisionTreeLoad",
      "revisionTreeListChildren",
      "revisionTreeClose",
      "storageClose",
    ]);
  });
});
