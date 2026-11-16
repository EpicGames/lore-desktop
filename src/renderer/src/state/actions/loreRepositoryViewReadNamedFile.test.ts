// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { loreRepositoryViewReadNamedFile } from "./loreRepositoryViewReadNamedFile";

import type { AwaitLoreInvokeOptions } from "@renderer/utils/awaitLoreInvoke";

const REPOSITORY_PATH = "/repos/fortnite";
const REPOSITORY_ID = "repo-1";
const REVISION = "rev-1";

const awaitLoreInvokeMock = vi.fn();

vi.mock("@renderer/utils/awaitLoreInvoke", () => ({
  awaitLoreInvoke: (options: AwaitLoreInvokeOptions<unknown>) =>
    awaitLoreInvokeMock(options),
}));

const FAKE_ADDRESS = { hash: "deadbeef" };

type Child = { name: string; kind: number; size?: number; address?: unknown };

function mockSequence(
  byParentNodeId: Record<number, Child[]>,
  fileContent?: string
) {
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
              size: child.size ?? 0,
              address: child.address ?? FAKE_ADDRESS,
            },
          } as never);
        });
      } else if (loreLibCall === "storageGet") {
        if (fileContent !== undefined) {
          const bytes = new TextEncoder().encode(fileContent);
          options.onEvent?.({
            tag: LoreEventTag.STORAGE_GET_DATA,
            data: { id: 1, address: FAKE_ADDRESS, offset: 0, bytes },
          } as never);
        }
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

describe("loreRepositoryViewReadNamedFile", () => {
  it("reads a named view file's content", async () => {
    mockSequence(
      {
        0: [{ name: "LoreViews", kind: 0 }],
        100: [{ name: "gameplay-weapons.view", kind: 1, size: 20 }],
      },
      "/Engine\n!/Engine/Plugins\n"
    );

    const action = await loreRepositoryViewReadNamedFile({
      repositoryPath: REPOSITORY_PATH,
      repository: REPOSITORY_ID,
      revision: REVISION,
      fileName: "gameplay-weapons.view",
    })(vi.fn(), vi.fn(), undefined);

    expect(loreRepositoryViewReadNamedFile.fulfilled.match(action)).toBe(true);
    if (!loreRepositoryViewReadNamedFile.fulfilled.match(action)) return;
    expect(action.payload).toBe("/Engine\n!/Engine/Plugins\n");

    const storageGetCall = awaitLoreInvokeMock.mock.calls.find(
      ([options]: [AwaitLoreInvokeOptions<unknown>]) =>
        options.args.loreLibCall === "storageGet"
    )?.[0] as AwaitLoreInvokeOptions<{
      items: { partition: string; address: unknown }[];
    }>;
    expect(storageGetCall.args.loreLibArgs.items[0]).toMatchObject({
      partition: REPOSITORY_ID,
      address: FAKE_ADDRESS,
    });
  });

  it("opens the store bound to the remote when a remoteUrl is given", async () => {
    mockSequence(
      {
        0: [{ name: "LoreViews", kind: 0 }],
        100: [{ name: "art.view", kind: 1, size: 5 }],
      },
      "/Art\n"
    );

    await loreRepositoryViewReadNamedFile({
      repositoryPath: REPOSITORY_PATH,
      repository: REPOSITORY_ID,
      revision: REVISION,
      fileName: "art.view",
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

  it("fails with the item's error when storageGet reports one, instead of returning empty content", async () => {
    mockSequence({
      0: [{ name: "LoreViews", kind: 0 }],
      100: [{ name: "art.view", kind: 1, size: 5 }],
    });
    const baseImplementation = awaitLoreInvokeMock.getMockImplementation()!;
    awaitLoreInvokeMock.mockImplementation(
      async (options: AwaitLoreInvokeOptions<unknown>) => {
        if (options.args.loreLibCall === "storageGet") {
          options.onEvent?.({
            tag: LoreEventTag.STORAGE_GET_ITEM_COMPLETE,
            data: {
              id: 1,
              error: { errorCode: 7, message: "Address not found" },
            },
          } as never);
          return { status: 0 };
        }
        return baseImplementation(options);
      }
    );

    const action = await loreRepositoryViewReadNamedFile({
      repositoryPath: REPOSITORY_PATH,
      repository: REPOSITORY_ID,
      revision: REVISION,
      fileName: "art.view",
    })(vi.fn(), vi.fn(), undefined);

    expect(loreRepositoryViewReadNamedFile.rejected.match(action)).toBe(true);
    expect(action.error.message).toBe("Address not found");
  });

  // The metadata size is the store's claim; the bytes actually streamed are
  // what has to stay under the cap.
  it("fails when more bytes stream in than the cap allows, whatever the metadata size says", async () => {
    mockSequence({
      0: [{ name: "LoreViews", kind: 0 }],
      100: [{ name: "art.view", kind: 1, size: 10 }],
    });
    const baseImplementation = awaitLoreInvokeMock.getMockImplementation()!;
    awaitLoreInvokeMock.mockImplementation(
      async (options: AwaitLoreInvokeOptions<unknown>) => {
        if (options.args.loreLibCall === "storageGet") {
          for (let i = 0; i < 3; i++) {
            const bytes = new Uint8Array(600_000).fill(0x2f);
            options.onEvent?.({
              tag: LoreEventTag.STORAGE_GET_DATA,
              data: {
                id: 1,
                address: FAKE_ADDRESS,
                offset: i * 600_000,
                bytes,
              },
            } as never);
          }
          return { status: 0 };
        }
        return baseImplementation(options);
      }
    );

    const action = await loreRepositoryViewReadNamedFile({
      repositoryPath: REPOSITORY_PATH,
      repository: REPOSITORY_ID,
      revision: REVISION,
      fileName: "art.view",
    })(vi.fn(), vi.fn(), undefined);

    expect(loreRepositoryViewReadNamedFile.rejected.match(action)).toBe(true);
    expect(action.error.message).toMatch(/1000000/);
  });

  it("fails when the content has more rules than the cap allows", async () => {
    const content = Array.from({ length: 2001 }, (_, i) => `/dir${i}`).join(
      "\n"
    );
    mockSequence(
      {
        0: [{ name: "LoreViews", kind: 0 }],
        100: [{ name: "many.view", kind: 1, size: content.length }],
      },
      content
    );

    const action = await loreRepositoryViewReadNamedFile({
      repositoryPath: REPOSITORY_PATH,
      repository: REPOSITORY_ID,
      revision: REVISION,
      fileName: "many.view",
    })(vi.fn(), vi.fn(), undefined);

    expect(loreRepositoryViewReadNamedFile.rejected.match(action)).toBe(true);
    expect(action.error.message).toMatch(/2000/);
  });

  it("fails when there is no LoreViews folder", async () => {
    mockSequence({ 0: [] });

    const action = await loreRepositoryViewReadNamedFile({
      repositoryPath: REPOSITORY_PATH,
      repository: REPOSITORY_ID,
      revision: REVISION,
      fileName: "gameplay-weapons.view",
    })(vi.fn(), vi.fn(), undefined);

    expect(loreRepositoryViewReadNamedFile.rejected.match(action)).toBe(true);
    expect(action.error.message).toMatch(/No LoreViews folder/);
  });

  it("fails when the named file no longer exists", async () => {
    mockSequence({
      0: [{ name: "LoreViews", kind: 0 }],
      100: [],
    });

    const action = await loreRepositoryViewReadNamedFile({
      repositoryPath: REPOSITORY_PATH,
      repository: REPOSITORY_ID,
      revision: REVISION,
      fileName: "gone.view",
    })(vi.fn(), vi.fn(), undefined);

    expect(loreRepositoryViewReadNamedFile.rejected.match(action)).toBe(true);
    expect(action.error.message).toMatch(/was not found/);
  });

  it("fails when the file is over the size cap", async () => {
    mockSequence({
      0: [{ name: "LoreViews", kind: 0 }],
      100: [{ name: "huge.view", kind: 1, size: 2_000_000 }],
    });

    const action = await loreRepositoryViewReadNamedFile({
      repositoryPath: REPOSITORY_PATH,
      repository: REPOSITORY_ID,
      revision: REVISION,
      fileName: "huge.view",
    })(vi.fn(), vi.fn(), undefined);

    expect(loreRepositoryViewReadNamedFile.rejected.match(action)).toBe(true);
    expect(action.error.message).toMatch(/too large/);
  });

  it("reassembles out-of-order chunks by offset", async () => {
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
          const byParent: Record<number, Child[]> = {
            0: [{ name: "LoreViews", kind: 0 }],
            100: [{ name: "big.view", kind: 1, size: 12 }],
          };
          (byParent[parentNodeId] ?? []).forEach((child, i) => {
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
                size: child.size ?? 0,
                address: FAKE_ADDRESS,
              },
            } as never);
          });
        } else if (loreLibCall === "storageGet") {
          // Second chunk delivered before the first.
          options.onEvent?.({
            tag: LoreEventTag.STORAGE_GET_DATA,
            data: {
              id: 1,
              address: FAKE_ADDRESS,
              offset: 6,
              bytes: new TextEncoder().encode("World"),
            },
          } as never);
          options.onEvent?.({
            tag: LoreEventTag.STORAGE_GET_DATA,
            data: {
              id: 1,
              address: FAKE_ADDRESS,
              offset: 0,
              bytes: new TextEncoder().encode("Hello,"),
            },
          } as never);
        }
        return { status: 0 };
      }
    );

    const action = await loreRepositoryViewReadNamedFile({
      repositoryPath: REPOSITORY_PATH,
      repository: REPOSITORY_ID,
      revision: REVISION,
      fileName: "big.view",
    })(vi.fn(), vi.fn(), undefined);

    expect(loreRepositoryViewReadNamedFile.fulfilled.match(action)).toBe(true);
    if (!loreRepositoryViewReadNamedFile.fulfilled.match(action)) return;
    expect(action.payload).toBe("Hello,World");
  });

  it("closes the opened handles even when storageGet fails", async () => {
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
          if (parentNodeId === 0) {
            options.onEvent?.({
              tag: LoreEventTag.REVISION_TREE_CHILD,
              data: {
                id: 0,
                nodeId: 101,
                name: "LoreViews",
                parentId: 0,
                kind: 0,
                stagedAction: 0,
                mode: 0,
                size: 0,
                address: FAKE_ADDRESS,
              },
            } as never);
          } else {
            options.onEvent?.({
              tag: LoreEventTag.REVISION_TREE_CHILD,
              data: {
                id: 0,
                nodeId: 200,
                name: "broken.view",
                parentId: parentNodeId,
                kind: 1,
                stagedAction: 0,
                mode: 0,
                size: 10,
                address: FAKE_ADDRESS,
              },
            } as never);
          }
        } else if (loreLibCall === "storageGet") {
          throw new Error("boom");
        }
        return { status: 0 };
      }
    );

    const action = await loreRepositoryViewReadNamedFile({
      repositoryPath: REPOSITORY_PATH,
      repository: REPOSITORY_ID,
      revision: REVISION,
      fileName: "broken.view",
    })(vi.fn(), vi.fn(), undefined);

    expect(loreRepositoryViewReadNamedFile.rejected.match(action)).toBe(true);
    const calls = awaitLoreInvokeMock.mock.calls.map(
      ([options]: [AwaitLoreInvokeOptions<unknown>]) => options.args.loreLibCall
    );
    expect(calls).toEqual([
      "storageOpen",
      "revisionTreeLoad",
      "revisionTreeListChildren",
      "revisionTreeListChildren",
      "storageGet",
      "revisionTreeClose",
      "storageClose",
    ]);
  });
});
