// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { loreRemoteRevisionTreeListChildren } from "./loreRemoteRevisionTreeListChildren";

import type { AwaitLoreInvokeOptions } from "@renderer/utils/awaitLoreInvoke";

const REMOTE_URL = "https://lore.example.com/fortnite";
const REPOSITORY_ID = "repo-1";
const REVISION = "rev-1";

const awaitLoreInvokeMock = vi.fn();

vi.mock("@renderer/utils/awaitLoreInvoke", () => ({
  awaitLoreInvoke: (options: AwaitLoreInvokeOptions<unknown>) =>
    awaitLoreInvokeMock(options),
}));

function mockSuccessfulSequence(children: { name: string; kind: number }[]) {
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

describe("loreRemoteRevisionTreeListChildren", () => {
  it("opens a remote store + tree, lists children, and maps node kinds", async () => {
    mockSuccessfulSequence([
      { name: "docs", kind: 0 }, // directory
      { name: "AGENTS.md", kind: 1 }, // file
      { name: "shortcut", kind: 2 }, // link
    ]);

    const action = await loreRemoteRevisionTreeListChildren({
      remoteUrl: REMOTE_URL,
      repository: REPOSITORY_ID,
      revision: REVISION,
    })(vi.fn(), vi.fn(), undefined);

    expect(loreRemoteRevisionTreeListChildren.fulfilled.match(action)).toBe(
      true
    );
    if (!loreRemoteRevisionTreeListChildren.fulfilled.match(action)) return;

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

    await loreRemoteRevisionTreeListChildren({
      remoteUrl: REMOTE_URL,
      repository: REPOSITORY_ID,
      revision: REVISION,
    })(vi.fn(), vi.fn(), undefined);

    const listCall = awaitLoreInvokeMock.mock.calls.find(
      ([options]: [AwaitLoreInvokeOptions<unknown>]) =>
        options.args.loreLibCall === "revisionTreeListChildren"
    )?.[0] as AwaitLoreInvokeOptions<{ parentNodeId: number }>;

    expect(listCall.args.loreLibArgs.parentNodeId).toBe(0);
  });

  it("wires an explicit parentNodeId into revisionTreeListChildren", async () => {
    mockSuccessfulSequence([]);

    await loreRemoteRevisionTreeListChildren({
      remoteUrl: REMOTE_URL,
      repository: REPOSITORY_ID,
      revision: REVISION,
      parentNodeId: 743,
    })(vi.fn(), vi.fn(), undefined);

    const listCall = awaitLoreInvokeMock.mock.calls.find(
      ([options]: [AwaitLoreInvokeOptions<unknown>]) =>
        options.args.loreLibCall === "revisionTreeListChildren"
    )?.[0] as AwaitLoreInvokeOptions<{
      handle: { handleId: number };
      parentNodeId: number;
    }>;

    expect(listCall.args.loreLibArgs).toEqual({
      handle: { handleId: 22 },
      parentNodeId: 743,
    });
  });

  it("rejects and still closes the opened handles when listChildren fails", async () => {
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

    const action = await loreRemoteRevisionTreeListChildren({
      remoteUrl: REMOTE_URL,
      repository: REPOSITORY_ID,
      revision: REVISION,
    })(vi.fn(), vi.fn(), undefined);

    expect(loreRemoteRevisionTreeListChildren.rejected.match(action)).toBe(
      true
    );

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
