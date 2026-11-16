// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag, LoreFileAction } from "@lore-vcs/sdk/types/enums";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { loreRepositoryViewDryRun } from "./loreRepositoryViewDryRun";

import type { AwaitLoreInvokeOptions } from "@renderer/utils/awaitLoreInvoke";

const REPOSITORY_PATH = "/repos/fortnite";
const REVISION = "rev-1";

const awaitLoreInvokeMock = vi.fn();

vi.mock("@renderer/utils/awaitLoreInvoke", () => ({
  awaitLoreInvoke: (options: AwaitLoreInvokeOptions<unknown>) =>
    awaitLoreInvokeMock(options),
}));

beforeEach(() => {
  awaitLoreInvokeMock.mockReset();
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("loreRepositoryViewDryRun", () => {
  it("passes dryRun, the revision, and viewRules through to the revisionSync invoke", async () => {
    awaitLoreInvokeMock.mockResolvedValue({ status: 0 });

    await loreRepositoryViewDryRun({
      repositoryPath: REPOSITORY_PATH,
      revision: REVISION,
      viewRules: ["/Engine", "!/Engine/Plugins"],
    })(vi.fn(), vi.fn(), undefined);

    const options = awaitLoreInvokeMock.mock
      .calls[0][0] as AwaitLoreInvokeOptions<{
      loreLibCall: string;
      loreLibArgs: Record<string, unknown>;
      loreGlobalArgs: Record<string, unknown>;
      viewRules?: string[];
    }>;
    expect(options.args.loreLibCall).toBe("revisionSync");
    expect(options.args.loreLibArgs).toEqual({ revision: REVISION });
    expect(options.args.loreGlobalArgs).toEqual({ dryRun: true });
    expect(options.args.viewRules).toEqual(["/Engine", "!/Engine/Plugins"]);
  });

  it("still forwards an empty viewRules for the Everything view — omitting it would mean 'don't touch the view' instead of 'clear it' (lore.ts)", async () => {
    awaitLoreInvokeMock.mockResolvedValue({ status: 0 });

    await loreRepositoryViewDryRun({
      repositoryPath: REPOSITORY_PATH,
      revision: REVISION,
      viewRules: [],
    })(vi.fn(), vi.fn(), undefined);

    const options = awaitLoreInvokeMock.mock
      .calls[0][0] as AwaitLoreInvokeOptions<{ viewRules?: string[] }>;
    expect(options.args.viewRules).toEqual([]);
  });

  it("passes offline through to loreGlobalArgs when set", async () => {
    awaitLoreInvokeMock.mockResolvedValue({ status: 0 });

    await loreRepositoryViewDryRun({
      repositoryPath: REPOSITORY_PATH,
      revision: REVISION,
      viewRules: [],
      offline: true,
    })(vi.fn(), vi.fn(), undefined);

    const options = awaitLoreInvokeMock.mock
      .calls[0][0] as AwaitLoreInvokeOptions<{
      loreGlobalArgs: Record<string, unknown>;
    }>;
    expect(options.args.loreGlobalArgs).toEqual({
      dryRun: true,
      offline: true,
    });
  });

  it("sums adds (count + bytes) and removes (count only) from REVISION_SYNC_FILE events", async () => {
    awaitLoreInvokeMock.mockImplementation(
      async (options: AwaitLoreInvokeOptions<unknown>) => {
        const file = (
          path: string,
          action: LoreFileAction,
          size: number,
          flagFile = true
        ) => ({
          tag: LoreEventTag.REVISION_SYNC_FILE,
          data: { path, action, size, flagFile },
        });
        options.onEvent?.(
          file("Engine/a.uasset", LoreFileAction.ADD, 1000) as never
        );
        options.onEvent?.(
          file("Engine/b.uasset", LoreFileAction.ADD, 2000) as never
        );
        options.onEvent?.(
          file("Content/old.uasset", LoreFileAction.DELETE, 500) as never
        );
        // A directory entry for the same change — excluded by flagFile.
        options.onEvent?.(
          file("Engine", LoreFileAction.ADD, 0, false) as never
        );
        return { status: 0 };
      }
    );

    const action = await loreRepositoryViewDryRun({
      repositoryPath: REPOSITORY_PATH,
      revision: REVISION,
      viewRules: ["/Engine"],
    })(vi.fn(), vi.fn(), undefined);

    expect(loreRepositoryViewDryRun.fulfilled.match(action)).toBe(true);
    if (!loreRepositoryViewDryRun.fulfilled.match(action)) return;
    expect(action.payload).toEqual({
      addFileCount: 2,
      addByteCount: 3000,
      removeFileCount: 1,
    });
  });

  it("rejects when the SDK refuses the sync (e.g. a modified tracked file)", async () => {
    awaitLoreInvokeMock.mockRejectedValue(
      new Error("Local modifications prevent synchronization")
    );

    const action = await loreRepositoryViewDryRun({
      repositoryPath: REPOSITORY_PATH,
      revision: REVISION,
      viewRules: ["/Engine"],
    })(vi.fn(), vi.fn(), undefined);

    expect(loreRepositoryViewDryRun.rejected.match(action)).toBe(true);
    expect(action.error.message).toBe(
      "Local modifications prevent synchronization"
    );
  });
});
