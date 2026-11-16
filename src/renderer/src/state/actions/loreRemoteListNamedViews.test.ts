// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreErrorCode, LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { loreRemoteListNamedViews } from "./loreRemoteListNamedViews";

import type { AwaitLoreInvokeOptions } from "@renderer/utils/awaitLoreInvoke";

const REMOTE_URL = "https://lore.example.com/fortnite";
const REPOSITORY_ID = "repo-1";
const REVISION = "rev-1";

const awaitLoreInvokeMock = vi.fn();

vi.mock("@renderer/utils/awaitLoreInvoke", () => ({
  awaitLoreInvoke: (options: AwaitLoreInvokeOptions<unknown>) =>
    awaitLoreInvokeMock(options),
}));

function mockOpenSequence() {
  return async (options: AwaitLoreInvokeOptions<unknown>) => {
    const { loreLibCall } = options.args;
    if (loreLibCall === "storageOpen") {
      options.onEvent?.({
        tag: LoreEventTag.STORAGE_OPENED,
        data: { handleId: 11 },
      } as never);
      return { status: 0 };
    } else if (loreLibCall === "revisionTreeLoad") {
      options.onEvent?.({
        tag: LoreEventTag.REVISION_TREE_LOADED,
        data: { handleId: 22 },
      } as never);
      return { status: 0 };
    }
    return undefined;
  };
}

beforeEach(() => {
  awaitLoreInvokeMock.mockReset();
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("loreRemoteListNamedViews", () => {
  it("resolves to an empty list when LoreViews/ does not exist", async () => {
    const openSequence = mockOpenSequence();
    awaitLoreInvokeMock.mockImplementation(
      async (options: AwaitLoreInvokeOptions<unknown>) => {
        const opened = await openSequence(options);
        if (opened !== undefined) return opened;
        if (options.args.loreLibCall === "revisionTreeResolvePath") {
          options.onEvent?.({
            tag: LoreEventTag.REVISION_TREE_RESOLVE_PATH_COMPLETE,
            data: { errorCode: LoreErrorCode.INVALID_ARGUMENTS },
          } as never);
          throw new Error("invalid arguments: path does not resolve to a node");
        }
        return { status: 0 };
      }
    );

    const action = await loreRemoteListNamedViews({
      remoteUrl: REMOTE_URL,
      repository: REPOSITORY_ID,
      revision: REVISION,
    })(vi.fn(), vi.fn(), undefined);

    expect(loreRemoteListNamedViews.fulfilled.match(action)).toBe(true);
    if (!loreRemoteListNamedViews.fulfilled.match(action)) return;
    expect(action.payload).toEqual([]);

    // Must not have attempted to list children of a folder that doesn't exist.
    const calls = awaitLoreInvokeMock.mock.calls.map(
      ([options]: [AwaitLoreInvokeOptions<unknown>]) => options.args.loreLibCall
    );
    expect(calls).not.toContain("revisionTreeListChildren");
  });

  it("rethrows an unrelated error from revisionTreeResolvePath", async () => {
    const openSequence = mockOpenSequence();
    awaitLoreInvokeMock.mockImplementation(
      async (options: AwaitLoreInvokeOptions<unknown>) => {
        const opened = await openSequence(options);
        if (opened !== undefined) return opened;
        if (options.args.loreLibCall === "revisionTreeResolvePath") {
          throw new Error("network error");
        }
        return { status: 0 };
      }
    );

    const action = await loreRemoteListNamedViews({
      remoteUrl: REMOTE_URL,
      repository: REPOSITORY_ID,
      revision: REVISION,
    })(vi.fn(), vi.fn(), undefined);

    expect(loreRemoteListNamedViews.rejected.match(action)).toBe(true);
    if (!loreRemoteListNamedViews.rejected.match(action)) return;
    expect(action.error.message).toBe("network error");
  });

  it("rethrows when resolvePath fails with a code other than INVALID_ARGUMENTS", async () => {
    const openSequence = mockOpenSequence();
    awaitLoreInvokeMock.mockImplementation(
      async (options: AwaitLoreInvokeOptions<unknown>) => {
        const opened = await openSequence(options);
        if (opened !== undefined) return opened;
        if (options.args.loreLibCall === "revisionTreeResolvePath") {
          options.onEvent?.({
            tag: LoreEventTag.REVISION_TREE_RESOLVE_PATH_COMPLETE,
            data: { errorCode: LoreErrorCode.INTERNAL },
          } as never);
          throw new Error("internal error");
        }
        return { status: 0 };
      }
    );

    const action = await loreRemoteListNamedViews({
      remoteUrl: REMOTE_URL,
      repository: REPOSITORY_ID,
      revision: REVISION,
    })(vi.fn(), vi.fn(), undefined);

    expect(loreRemoteListNamedViews.rejected.match(action)).toBe(true);
    if (!loreRemoteListNamedViews.rejected.match(action)) return;
    expect(action.error.message).toBe("internal error");
  });

  it("lists only *.view files under LoreViews/, filtering out other children", async () => {
    const openSequence = mockOpenSequence();
    awaitLoreInvokeMock.mockImplementation(
      async (options: AwaitLoreInvokeOptions<unknown>) => {
        const opened = await openSequence(options);
        if (opened !== undefined) return opened;
        if (options.args.loreLibCall === "revisionTreeResolvePath") {
          options.onEvent?.({
            tag: LoreEventTag.REVISION_TREE_RESOLVE_PATH_COMPLETE,
            data: { errorCode: LoreErrorCode.NONE, nodeId: 50 },
          } as never);
        } else if (options.args.loreLibCall === "revisionTreeListChildren") {
          const children = [
            { name: "frontend.view", nodeId: 51, kind: 1 },
            { name: "README.md", nodeId: 52, kind: 1 },
            { name: "backend.view", nodeId: 53, kind: 1 },
            { name: "subfolder", nodeId: 54, kind: 0 },
          ];
          children.forEach((child) => {
            options.onEvent?.({
              tag: LoreEventTag.REVISION_TREE_CHILD,
              data: {
                id: 0,
                nodeId: child.nodeId,
                name: child.name,
                parentId: 50,
                kind: child.kind,
                stagedAction: 0,
                mode: 0,
                size: 0,
              },
            } as never);
          });
        }
        return { status: 0 };
      }
    );

    const action = await loreRemoteListNamedViews({
      remoteUrl: REMOTE_URL,
      repository: REPOSITORY_ID,
      revision: REVISION,
    })(vi.fn(), vi.fn(), undefined);

    expect(loreRemoteListNamedViews.fulfilled.match(action)).toBe(true);
    if (!loreRemoteListNamedViews.fulfilled.match(action)) return;
    expect(action.payload).toEqual([
      { fileName: "frontend.view", nodeId: 51 },
      { fileName: "backend.view", nodeId: 53 },
    ]);

    const listCall = awaitLoreInvokeMock.mock.calls.find(
      ([options]: [AwaitLoreInvokeOptions<unknown>]) =>
        options.args.loreLibCall === "revisionTreeListChildren"
    )?.[0] as AwaitLoreInvokeOptions<{ parentNodeId: number }>;
    expect(listCall.args.loreLibArgs.parentNodeId).toBe(50);
  });
});
