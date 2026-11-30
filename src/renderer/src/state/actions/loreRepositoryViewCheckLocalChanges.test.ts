// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag, LoreFileAction } from "@lore-vcs/sdk/types/enums";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { loreRepositoryViewCheckLocalChanges } from "./loreRepositoryViewCheckLocalChanges";

import type { AwaitLoreInvokeOptions } from "@renderer/utils/awaitLoreInvoke";

const REPOSITORY_PATH = "/repos/fortnite";

const awaitLoreInvokeMock = vi.fn();
const logInfo = vi.hoisted(() => vi.fn());

vi.mock("electron-log/renderer", () => ({ default: { info: logInfo } }));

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

describe("loreRepositoryViewCheckLocalChanges", () => {
  it("skips the status call entirely when there is nothing to check", async () => {
    const action = await loreRepositoryViewCheckLocalChanges({
      repositoryPath: REPOSITORY_PATH,
      droppedFolders: [],
    })(vi.fn(), vi.fn(), undefined);

    expect(loreRepositoryViewCheckLocalChanges.fulfilled.match(action)).toBe(
      true
    );
    if (!loreRepositoryViewCheckLocalChanges.fulfilled.match(action)) return;
    expect(action.payload).toEqual([]);
    expect(awaitLoreInvokeMock).not.toHaveBeenCalled();
  });

  it("logs the scan's reason under its command id", async () => {
    awaitLoreInvokeMock.mockResolvedValue({ status: 0 });

    await loreRepositoryViewCheckLocalChanges({
      repositoryPath: REPOSITORY_PATH,
      droppedFolders: ["Docs"],
    })(vi.fn(), vi.fn(), undefined);

    const { commandId } = (
      awaitLoreInvokeMock.mock.calls[0][0] as AwaitLoreInvokeOptions<unknown>
    ).args;
    expect(logInfo).toHaveBeenCalledWith(
      `[scan] ${commandId} started: view-apply-check`
    );
  });

  it("scopes the scan to the dropped folders via `paths`, as absolute paths — the SDK rejects relative ones with 'invalid path' (resolved against the calling process's own cwd, not the repository)", async () => {
    awaitLoreInvokeMock.mockResolvedValue({ status: 0 });

    await loreRepositoryViewCheckLocalChanges({
      repositoryPath: REPOSITORY_PATH,
      droppedFolders: ["Plugins/Other", "Docs"],
    })(vi.fn(), vi.fn(), undefined);

    const options = awaitLoreInvokeMock.mock
      .calls[0][0] as AwaitLoreInvokeOptions<{
      scan: boolean;
      paths?: string[];
    }>;
    expect(options.args.loreLibArgs).toEqual({
      scan: true,
      paths: ["/repos/fortnite/Plugins/Other", "/repos/fortnite/Docs"],
    });
  });

  it("drops a trailing slash from repositoryPath before joining, so the absolute path has no double slash", async () => {
    awaitLoreInvokeMock.mockResolvedValue({ status: 0 });

    await loreRepositoryViewCheckLocalChanges({
      repositoryPath: "/repos/fortnite/",
      droppedFolders: ["Docs"],
    })(vi.fn(), vi.fn(), undefined);

    const options = awaitLoreInvokeMock.mock
      .calls[0][0] as AwaitLoreInvokeOptions<{
      scan: boolean;
      paths?: string[];
    }>;
    expect(options.args.loreLibArgs).toEqual({
      scan: true,
      paths: ["/repos/fortnite/Docs"],
    });
  });

  it("normalizes a Windows (backslash) repositoryPath before joining, so paths don't mix separators", async () => {
    awaitLoreInvokeMock.mockResolvedValue({ status: 0 });

    await loreRepositoryViewCheckLocalChanges({
      repositoryPath: "C:\\repos\\fortnite",
      droppedFolders: ["Docs"],
    })(vi.fn(), vi.fn(), undefined);

    const options = awaitLoreInvokeMock.mock
      .calls[0][0] as AwaitLoreInvokeOptions<{
      scan: boolean;
      paths?: string[];
    }>;
    expect(options.args.loreLibArgs).toEqual({
      scan: true,
      paths: ["C:/repos/fortnite/Docs"],
    });
  });

  it("omits `paths` (scans everything) when scanEverything is set", async () => {
    awaitLoreInvokeMock.mockResolvedValue({ status: 0 });

    await loreRepositoryViewCheckLocalChanges({
      repositoryPath: REPOSITORY_PATH,
      droppedFolders: [],
      scanEverything: true,
    })(vi.fn(), vi.fn(), undefined);

    expect(awaitLoreInvokeMock).toHaveBeenCalledTimes(1);
    const options = awaitLoreInvokeMock.mock
      .calls[0][0] as AwaitLoreInvokeOptions<{
      scan: boolean;
      paths?: string[];
    }>;
    expect(options.args.loreLibArgs).toEqual({ scan: true });
  });

  it("reports a modified tracked file (flagDirty) and a newly added untracked file (action ADD)", async () => {
    awaitLoreInvokeMock.mockImplementation(
      async (options: AwaitLoreInvokeOptions<unknown>) => {
        options.onEvent?.({
          tag: LoreEventTag.REPOSITORY_STATUS_FILE,
          data: {
            path: "Docs/notes.txt",
            action: LoreFileAction.KEEP,
            flagDirty: true,
          },
        } as never);
        options.onEvent?.({
          tag: LoreEventTag.REPOSITORY_STATUS_FILE,
          data: {
            path: "Docs/new-untracked.txt",
            action: LoreFileAction.ADD,
            flagDirty: false,
          },
        } as never);
        return { status: 0 };
      }
    );

    const action = await loreRepositoryViewCheckLocalChanges({
      repositoryPath: REPOSITORY_PATH,
      droppedFolders: ["Docs"],
    })(vi.fn(), vi.fn(), undefined);

    expect(loreRepositoryViewCheckLocalChanges.fulfilled.match(action)).toBe(
      true
    );
    if (!loreRepositoryViewCheckLocalChanges.fulfilled.match(action)) return;
    expect(action.payload).toEqual([
      { path: "Docs/notes.txt", action: LoreFileAction.KEEP },
      { path: "Docs/new-untracked.txt", action: LoreFileAction.ADD },
    ]);
  });

  it("ignores a clean, unchanged file (KEEP, not dirty)", async () => {
    awaitLoreInvokeMock.mockImplementation(
      async (options: AwaitLoreInvokeOptions<unknown>) => {
        options.onEvent?.({
          tag: LoreEventTag.REPOSITORY_STATUS_FILE,
          data: {
            path: "Docs/unchanged.txt",
            action: LoreFileAction.KEEP,
            flagDirty: false,
          },
        } as never);
        return { status: 0 };
      }
    );

    const action = await loreRepositoryViewCheckLocalChanges({
      repositoryPath: REPOSITORY_PATH,
      droppedFolders: ["Docs"],
    })(vi.fn(), vi.fn(), undefined);

    expect(loreRepositoryViewCheckLocalChanges.fulfilled.match(action)).toBe(
      true
    );
    if (!loreRepositoryViewCheckLocalChanges.fulfilled.match(action)) return;
    expect(action.payload).toEqual([]);
  });
});
