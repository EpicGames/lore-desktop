// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { hashRepositoryPath } from "@renderer/utils/hashRepositoryPath";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { loreFileStage } from "./loreFileStage";
import { loreFileUnstage } from "./loreFileUnstage";
import { loreRevisionCommit } from "./loreRevisionCommit";

import type { RootState } from "../store";

vi.mock("@renderer/utils/awaitLoreInvoke", () => ({
  awaitLoreInvoke: vi.fn(() => Promise.resolve({ status: 0 })),
}));

vi.mock("@renderer/utils/removeTempFiles", () => ({
  removeTempFiles: vi.fn(() => Promise.resolve([])),
}));

vi.mock("./loreBranchMergeResolve", () => ({
  loreBranchMergeResolve: vi.fn(),
}));
vi.mock("./loreBranchMergeResolveMine", () => ({
  loreBranchMergeResolveMine: vi.fn(),
}));
vi.mock("./loreBranchMergeResolveTheirs", () => ({
  loreBranchMergeResolveTheirs: vi.fn(),
}));
vi.mock("./loreFileStage", () => ({
  loreFileStage: vi.fn(),
}));
vi.mock("./loreFileUnstage", () => ({
  loreFileUnstage: vi.fn(),
}));

const REPO_PATH = "/path/to/repo";
const REPO_ID = "repo-1";
const REPO_HASH = hashRepositoryPath(REPO_PATH);

function makeState(
  overrides: Partial<{
    optimisticStaging: Record<string, boolean | undefined>;
    statusFiles: Array<{ path: string; flagStaged: boolean }>;
    repositoryPath: string;
  }> = {}
): RootState {
  const repoHash = overrides.repositoryPath
    ? hashRepositoryPath(overrides.repositoryPath)
    : REPO_HASH;
  return {
    submitFlow: {
      commitDraft: {},
      conflictResolutions: {},
      blockConflictResolutions: {},
      conflictOriginalContents: {},
      conflictInitialized: {},
      optimisticStaging: overrides.optimisticStaging
        ? { [REPO_ID]: overrides.optimisticStaging }
        : {},
      manuallyEditedBlocks: {},
      conflictEditedContents: {},
      conflictResultFileSizes: {},
      conflictContentRevision: 0,
    },
    repositories: {
      list: {
        [repoHash]: {
          statusFiles: overrides.statusFiles ?? [],
        },
      },
    },
  } as unknown as RootState;
}

describe("loreRevisionCommit", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("reads fresh state after awaits so a mid-commit staging toggle is respected", async () => {
    // Initial state: file is NOT staged optimistically
    const initialState = makeState({
      statusFiles: [{ path: "src/a.ts", flagStaged: false }],
    });

    // After the merge-resolve awaits, the user toggled staging on
    const postAwaitState = makeState({
      optimisticStaging: { "src/a.ts": true },
      statusFiles: [{ path: "src/a.ts", flagStaged: false }],
    });

    let getStateCallCount = 0;
    const getState = vi.fn(() => {
      getStateCallCount++;
      // First call returns initial state (no optimistic staging)
      // Second call returns state with the toggle applied
      return getStateCallCount === 1 ? initialState : postAwaitState;
    });

    const dispatch = vi.fn((_action: unknown) => ({
      unwrap: () => Promise.resolve(undefined),
      then: (fn: (v: unknown) => unknown) =>
        Promise.resolve(undefined).then(fn),
    }));

    const thunk = loreRevisionCommit({
      repositoryPath: REPO_PATH,
      repositoryId: REPO_ID,
      message: "test commit",
    });

    await thunk(dispatch, getState, undefined);

    // The staging toggle (src/a.ts → true) should trigger loreFileStage
    expect(loreFileStage).toHaveBeenCalledWith({
      repositoryPath: REPO_PATH,
      repositoryId: REPO_ID,
      paths: [`${REPO_PATH}/src/a.ts`],
    });
  });

  it("does not stage files when optimistic staging is empty", async () => {
    const state = makeState({
      statusFiles: [{ path: "src/a.ts", flagStaged: false }],
    });

    const getState = vi.fn(() => state);
    const dispatch = vi.fn(() => ({
      unwrap: () => Promise.resolve(undefined),
      then: (fn: (v: unknown) => unknown) =>
        Promise.resolve(undefined).then(fn),
    }));

    const thunk = loreRevisionCommit({
      repositoryPath: REPO_PATH,
      repositoryId: REPO_ID,
      message: "test commit",
    });

    await thunk(dispatch, getState, undefined);

    expect(loreFileStage).not.toHaveBeenCalled();
    expect(loreFileUnstage).not.toHaveBeenCalled();
  });

  it("unstages files toggled off during the commit", async () => {
    const initialState = makeState({
      statusFiles: [{ path: "src/b.ts", flagStaged: true }],
    });

    const postAwaitState = makeState({
      optimisticStaging: { "src/b.ts": false },
      statusFiles: [{ path: "src/b.ts", flagStaged: true }],
    });

    let getStateCallCount = 0;
    const getState = vi.fn(() => {
      getStateCallCount++;
      return getStateCallCount === 1 ? initialState : postAwaitState;
    });

    const dispatch = vi.fn(() => ({
      unwrap: () => Promise.resolve(undefined),
      then: (fn: (v: unknown) => unknown) =>
        Promise.resolve(undefined).then(fn),
    }));

    const thunk = loreRevisionCommit({
      repositoryPath: REPO_PATH,
      repositoryId: REPO_ID,
      message: "test commit",
    });

    await thunk(dispatch, getState, undefined);

    expect(loreFileUnstage).toHaveBeenCalledWith({
      repositoryPath: REPO_PATH,
      repositoryId: REPO_ID,
      paths: [`${REPO_PATH}/src/b.ts`],
    });
  });

  // Windows inputs follow the codebase-wide convention: repositoryPath passes
  // through unchanged and absolute paths are `${repositoryPath}/${relative}`
  // (mixed separators, which the SDK accepts — same concat the file-tree
  // selector uses for fullPath).
  describe("Windows-style paths", () => {
    const WIN_REPO = "C:\\work\\repo";

    const run = async (state: {
      optimisticStaging: Record<string, boolean>;
      statusFiles: Array<{ path: string; flagStaged: boolean }>;
    }) => {
      const getState = vi.fn(() =>
        makeState({ ...state, repositoryPath: WIN_REPO })
      );
      const dispatch = vi.fn(() => ({
        unwrap: () => Promise.resolve(undefined),
        then: (fn: (v: unknown) => unknown) =>
          Promise.resolve(undefined).then(fn),
      }));
      await loreRevisionCommit({
        repositoryPath: WIN_REPO,
        repositoryId: REPO_ID,
        message: "test commit",
      })(dispatch, getState, undefined);
    };

    it("builds stage paths off a drive-letter repositoryPath unchanged", async () => {
      await run({
        optimisticStaging: { "src/a.ts": true },
        statusFiles: [{ path: "src/a.ts", flagStaged: false }],
      });

      expect(loreFileStage).toHaveBeenCalledWith({
        repositoryPath: WIN_REPO,
        repositoryId: REPO_ID,
        paths: [`${WIN_REPO}/src/a.ts`],
      });
    });

    // Status and toggle keys come from the same status source, so
    // backslash-separated relative paths must match exactly — a separator
    // mismatch here would misread every toggle as a change.
    it("matches backslash-separated status and toggle keys", async () => {
      await run({
        optimisticStaging: { "src\\a.ts": true, "src\\b.ts": false },
        statusFiles: [
          { path: "src\\a.ts", flagStaged: false },
          { path: "src\\b.ts", flagStaged: true },
        ],
      });

      expect(loreFileStage).toHaveBeenCalledWith({
        repositoryPath: WIN_REPO,
        repositoryId: REPO_ID,
        paths: [`${WIN_REPO}/src\\a.ts`],
      });
      expect(loreFileUnstage).toHaveBeenCalledWith({
        repositoryPath: WIN_REPO,
        repositoryId: REPO_ID,
        paths: [`${WIN_REPO}/src\\b.ts`],
      });
    });

    it("issues no stage/unstage when Windows toggles already match status", async () => {
      await run({
        optimisticStaging: { "src\\a.ts": true },
        statusFiles: [{ path: "src\\a.ts", flagStaged: true }],
      });

      expect(loreFileStage).not.toHaveBeenCalled();
      expect(loreFileUnstage).not.toHaveBeenCalled();
    });
  });
});
