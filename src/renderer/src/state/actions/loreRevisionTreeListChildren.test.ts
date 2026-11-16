// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  loreRevisionTreeListChildren,
  resolveRepositoryRevision,
} from "./loreRevisionTreeListChildren";

import type { AwaitLoreInvokeOptions } from "@renderer/utils/awaitLoreInvoke";

const REPOSITORY_PATH = "/repos/fortnite";
const REPOSITORY_ID = "repo-1";
const REVISION = "rev-1";

const awaitLoreInvokeMock = vi.fn();

vi.mock("@renderer/utils/awaitLoreInvoke", () => ({
  awaitLoreInvoke: (options: AwaitLoreInvokeOptions<unknown>) =>
    awaitLoreInvokeMock(options),
}));

// Drives onEvent per loreLibCall, mirroring what main's real invoke handler delivers for each step.
function mockSuccessfulSequence(children: { name: string; kind: number }[]) {
  awaitLoreInvokeMock.mockImplementation(
    async (options: AwaitLoreInvokeOptions<unknown>) => {
      const { loreLibCall } = options.args;
      if (loreLibCall === "repositoryStatus") {
        options.onEvent?.({
          tag: LoreEventTag.REPOSITORY_STATUS_REVISION,
          data: { repository: REPOSITORY_ID, revision: REVISION },
        } as never);
      } else if (loreLibCall === "storageOpen") {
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
        children.forEach((child, i) => {
          options.onEvent?.({
            tag: LoreEventTag.REVISION_TREE_CHILD,
            data: {
              id: 0,
              nodeId: 100 + i,
              name: child.name,
              parentId: 0,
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

describe("resolveRepositoryRevision", () => {
  it("resolves the repository/revision pair from repositoryStatus", async () => {
    mockSuccessfulSequence([]);

    const pin = await resolveRepositoryRevision(REPOSITORY_PATH);

    expect(pin).toEqual({ repository: REPOSITORY_ID, revision: REVISION });
  });

  it("throws when repositoryStatus never reports a revision", async () => {
    awaitLoreInvokeMock.mockResolvedValue({ status: 0 });

    await expect(resolveRepositoryRevision(REPOSITORY_PATH)).rejects.toThrow(
      "repositoryStatus did not report a revision"
    );
  });
});

describe("loreRevisionTreeListChildren", () => {
  it("opens a store + tree handle, lists children, and maps node kinds", async () => {
    mockSuccessfulSequence([
      { name: "docs", kind: 0 }, // directory
      { name: "AGENTS.md", kind: 1 }, // file
      { name: "shortcut", kind: 2 }, // link
    ]);

    const action = await loreRevisionTreeListChildren({
      repositoryPath: REPOSITORY_PATH,
      repository: REPOSITORY_ID,
      revision: REVISION,
    })(vi.fn(), vi.fn(), undefined);

    expect(loreRevisionTreeListChildren.fulfilled.match(action)).toBe(true);
    if (!loreRevisionTreeListChildren.fulfilled.match(action)) return;

    expect(action.payload).toEqual([
      { name: "docs", nodeId: 100, type: "directory", size: 10 },
      { name: "AGENTS.md", nodeId: 101, type: "file", size: 11 },
      { name: "shortcut", nodeId: 102, type: "symlink", size: 12 },
    ]);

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

  it("defaults parentNodeId to the tree root", async () => {
    mockSuccessfulSequence([]);

    await loreRevisionTreeListChildren({
      repositoryPath: REPOSITORY_PATH,
      repository: REPOSITORY_ID,
      revision: REVISION,
    })(vi.fn(), vi.fn(), undefined);

    const listCall = awaitLoreInvokeMock.mock.calls.find(
      ([options]: [AwaitLoreInvokeOptions<unknown>]) =>
        options.args.loreLibCall === "revisionTreeListChildren"
    )?.[0] as AwaitLoreInvokeOptions<{ parentNodeId: number }>;

    expect(listCall.args.loreLibArgs.parentNodeId).toBe(0);
  });

  it("wires the opened store/tree handle ids into the follow-up calls", async () => {
    mockSuccessfulSequence([]);

    await loreRevisionTreeListChildren({
      repositoryPath: REPOSITORY_PATH,
      repository: REPOSITORY_ID,
      revision: REVISION,
      parentNodeId: 743,
    })(vi.fn(), vi.fn(), undefined);

    const byCall = Object.fromEntries(
      awaitLoreInvokeMock.mock.calls.map(
        ([options]: [AwaitLoreInvokeOptions<unknown>]) => [
          options.args.loreLibCall,
          options.args.loreLibArgs as Record<string, unknown>,
        ]
      )
    );

    // storageOpen reads its own repositoryPath arg, not the envelope's.
    expect(byCall.storageOpen).toEqual({ repositoryPath: REPOSITORY_PATH });
    expect(byCall.revisionTreeLoad).toMatchObject({
      store: { handleId: 11 },
      repository: REPOSITORY_ID,
      revisionHash: REVISION,
    });
    expect(byCall.revisionTreeListChildren).toEqual({
      handle: { handleId: 22 },
      parentNodeId: 743,
    });
    expect(byCall.revisionTreeClose).toEqual({ handle: { handleId: 22 } });
    expect(byCall.storageClose).toEqual({ handle: { handleId: 11 } });
  });

  it("still closes the opened handles when listChildren fails", async () => {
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

    const action = await loreRevisionTreeListChildren({
      repositoryPath: REPOSITORY_PATH,
      repository: REPOSITORY_ID,
      revision: REVISION,
    })(vi.fn(), vi.fn(), undefined);

    expect(loreRevisionTreeListChildren.rejected.match(action)).toBe(true);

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

  it("closes only the store handle when the tree never loads", async () => {
    awaitLoreInvokeMock.mockImplementation(
      async (options: AwaitLoreInvokeOptions<unknown>) => {
        const { loreLibCall } = options.args;
        if (loreLibCall === "storageOpen") {
          options.onEvent?.({
            tag: LoreEventTag.STORAGE_OPENED,
            data: { handleId: 11 },
          } as never);
        }
        // revisionTreeLoad reports no handle: simulates a failed load.
        return { status: 0 };
      }
    );

    const action = await loreRevisionTreeListChildren({
      repositoryPath: REPOSITORY_PATH,
      repository: REPOSITORY_ID,
      revision: REVISION,
    })(vi.fn(), vi.fn(), undefined);

    expect(loreRevisionTreeListChildren.rejected.match(action)).toBe(true);

    const calls = awaitLoreInvokeMock.mock.calls.map(
      ([options]: [AwaitLoreInvokeOptions<unknown>]) => options.args.loreLibCall
    );
    expect(calls).toEqual(["storageOpen", "revisionTreeLoad", "storageClose"]);
  });
});
