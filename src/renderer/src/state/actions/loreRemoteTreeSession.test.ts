// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { withRemoteTreeSession } from "./loreRemoteTreeSession";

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

describe("withRemoteTreeSession", () => {
  it("opens an in-memory remote store + tree, runs the work, then closes both", async () => {
    mockOpenSequence();
    const work = vi.fn().mockResolvedValue("done");

    const result = await withRemoteTreeSession(
      { remoteUrl: REMOTE_URL, repository: REPOSITORY_ID, revision: REVISION },
      work
    );

    expect(result).toBe("done");
    expect(work).toHaveBeenCalledWith({ storeHandleId: 11, treeHandleId: 22 });

    const calls = awaitLoreInvokeMock.mock.calls.map(
      ([options]: [AwaitLoreInvokeOptions<unknown>]) => options.args.loreLibCall
    );
    expect(calls).toEqual([
      "storageOpen",
      "revisionTreeLoad",
      "revisionTreeClose",
      "storageClose",
    ]);
  });

  it("opens storageOpen in-memory, bound to the remote, with no local repositoryPath", async () => {
    mockOpenSequence();

    await withRemoteTreeSession(
      { remoteUrl: REMOTE_URL, repository: REPOSITORY_ID, revision: REVISION },
      async () => undefined
    );

    const openCall = awaitLoreInvokeMock.mock.calls.find(
      ([options]: [AwaitLoreInvokeOptions<unknown>]) =>
        options.args.loreLibCall === "storageOpen"
    )?.[0] as AwaitLoreInvokeOptions<{
      inMemory: boolean;
      hasRemoteConfig: boolean;
      remoteConfig: { remoteUrl: string };
    }>;

    expect(openCall.args.repositoryPath).toBe("");
    expect(openCall.args.loreLibArgs).toEqual({
      inMemory: true,
      hasRemoteConfig: true,
      remoteConfig: { remoteUrl: REMOTE_URL },
    });
  });

  it("wires the opened store handle into revisionTreeLoad", async () => {
    mockOpenSequence();

    await withRemoteTreeSession(
      { remoteUrl: REMOTE_URL, repository: REPOSITORY_ID, revision: REVISION },
      async () => undefined
    );

    const loadCall = awaitLoreInvokeMock.mock.calls.find(
      ([options]: [AwaitLoreInvokeOptions<unknown>]) =>
        options.args.loreLibCall === "revisionTreeLoad"
    )?.[0] as AwaitLoreInvokeOptions<{
      store: { handleId: number };
      repository: string;
      revisionHash: string;
    }>;

    expect(loadCall.args.loreLibArgs).toEqual({
      store: { handleId: 11 },
      repository: REPOSITORY_ID,
      revisionHash: REVISION,
    });
  });

  it("propagates the work's error and still closes both handles", async () => {
    mockOpenSequence();
    const work = vi.fn().mockRejectedValue(new Error("boom"));

    await expect(
      withRemoteTreeSession(
        {
          remoteUrl: REMOTE_URL,
          repository: REPOSITORY_ID,
          revision: REVISION,
        },
        work
      )
    ).rejects.toThrow("boom");

    const calls = awaitLoreInvokeMock.mock.calls.map(
      ([options]: [AwaitLoreInvokeOptions<unknown>]) => options.args.loreLibCall
    );
    expect(calls).toEqual([
      "storageOpen",
      "revisionTreeLoad",
      "revisionTreeClose",
      "storageClose",
    ]);
  });

  it("closes only the store handle when the tree never loads", async () => {
    awaitLoreInvokeMock.mockImplementation(
      async (options: AwaitLoreInvokeOptions<unknown>) => {
        if (options.args.loreLibCall === "storageOpen") {
          options.onEvent?.({
            tag: LoreEventTag.STORAGE_OPENED,
            data: { handleId: 11 },
          } as never);
        }
        return { status: 0 };
      }
    );

    await expect(
      withRemoteTreeSession(
        {
          remoteUrl: REMOTE_URL,
          repository: REPOSITORY_ID,
          revision: REVISION,
        },
        async () => undefined
      )
    ).rejects.toThrow("revisionTreeLoad did not report a handle");

    const calls = awaitLoreInvokeMock.mock.calls.map(
      ([options]: [AwaitLoreInvokeOptions<unknown>]) => options.args.loreLibCall
    );
    expect(calls).toEqual(["storageOpen", "revisionTreeLoad", "storageClose"]);
  });

  it("throws without attempting any close when storageOpen never reports a handle", async () => {
    awaitLoreInvokeMock.mockResolvedValue({ status: 0 });

    await expect(
      withRemoteTreeSession(
        {
          remoteUrl: REMOTE_URL,
          repository: REPOSITORY_ID,
          revision: REVISION,
        },
        async () => undefined
      )
    ).rejects.toThrow("storageOpen did not report a handle");

    expect(awaitLoreInvokeMock).toHaveBeenCalledTimes(1);
  });

  it("does not let a close failure shadow the real error", async () => {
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
        } else if (
          loreLibCall === "revisionTreeClose" ||
          loreLibCall === "storageClose"
        ) {
          throw new Error("close failed");
        }
        return { status: 0 };
      }
    );

    await expect(
      withRemoteTreeSession(
        {
          remoteUrl: REMOTE_URL,
          repository: REPOSITORY_ID,
          revision: REVISION,
        },
        async () => {
          throw new Error("work failed");
        }
      )
    ).rejects.toThrow("work failed");
  });
});
