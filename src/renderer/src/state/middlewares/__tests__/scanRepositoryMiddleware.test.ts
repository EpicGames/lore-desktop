// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Regression tests for the conflict gate. A conflict must only suppress the FS
// scan (loreRepositoryScan overwrites statusFiles and strips flagConflict). The
// first-time count and the large-repo "Scan now" classification must still run
// even while a conflict is present — they never touch statusFiles — so an
// uncounted repo is always counted and a large repo is always marked large.
//
// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from "vitest";

import { loreLoadRepository } from "../../actions/loreLoadRepository";
import { loreRepositoryCount } from "../../actions/loreRepositoryCount";
import { loreRepositoryScan } from "../../actions/loreRepositoryScan";
import { lastLoadedRepositorySelector } from "../../selectors/lastLoadedRepositorySelector";
import {
  setRepositoryFileCount,
  setRepositoryScanState,
} from "../../slices/repositoriesSlice";
import { scanRepositoryMiddleware } from "../scanRepositoryMiddleware";

import type { SliceRepository } from "../../slices/repositoriesSlice";
import type { AppDispatch, RootState } from "../../store";
import type { MiddlewareAPI } from "@reduxjs/toolkit";

const REPO_PATH = "/repo";
const REPO_ID = "repo-1";
const THRESHOLD = 1_000_000;

vi.mock("../../actions/loreRepositoryScan", () => ({
  loreRepositoryScan: vi.fn((arg) => ({
    type: "lore/repositoryScan/mock",
    arg,
  })),
}));

// loreRepositoryCount is awaited via .unwrap(); dispatch returns a thenable
// exposing unwrap() so the middleware can read result.files.
const countResult = { files: 0 };
vi.mock("../../actions/loreRepositoryCount", () => ({
  loreRepositoryCount: vi.fn((arg) => ({
    type: "lore/repositoryCount/mock",
    arg,
  })),
}));

vi.mock("../../slices/repositoriesSlice", () => ({
  setRepositoryScanState: vi.fn((arg) => ({
    type: "repositories/setRepositoryScanState",
    payload: arg,
  })),
  setRepositoryFileCount: vi.fn((arg) => ({
    type: "repositories/setRepositoryFileCount",
    payload: arg,
  })),
}));

vi.mock("../../selectors/lastLoadedRepositorySelector", () => ({
  lastLoadedRepositorySelector: vi.fn(),
}));

const setSelectedRepository = (repo: Partial<SliceRepository>) => {
  vi.mocked(lastLoadedRepositorySelector).mockReturnValue({
    id: REPO_ID,
    repositoryPath: REPO_PATH,
    statusFiles: [],
    ...repo,
  } as unknown as SliceRepository);
};

function makeStoreApi() {
  const dispatch = vi.fn((action: unknown) => {
    // Only the count thunk's dispatch result is unwrapped by the middleware.
    if ((action as { type?: string })?.type === "lore/repositoryCount/mock") {
      return { unwrap: () => Promise.resolve(countResult) };
    }
    return action;
  });
  const storeApi = {
    getState: vi.fn(() => ({}) as RootState),
    dispatch,
  } as unknown as MiddlewareAPI<AppDispatch, RootState>;
  return { storeApi, dispatch };
}

const loadAction = (arg: Record<string, unknown> = {}) =>
  loreLoadRepository.fulfilled({} as never, "req-1", arg as never);

// Runs the middleware and flushes the awaited count microtask chain.
const run = async (
  storeApi: MiddlewareAPI<AppDispatch, RootState>,
  arg: Record<string, unknown> = {}
) => {
  const next = vi.fn((a) => a);
  await scanRepositoryMiddleware(storeApi)(next)(loadAction(arg));
  // Let the awaited count/unwrap promise chain settle.
  await Promise.resolve();
  await Promise.resolve();
};

describe("scanRepositoryMiddleware conflict gate", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    countResult.files = 0;
  });

  it("first open, large repo WITH conflict: counts, persists, marks unscanned, does NOT scan", async () => {
    setSelectedRepository({
      fileCount: undefined,
      statusFiles: [{ flagConflict: true }] as never,
    });
    countResult.files = THRESHOLD + 1;
    const { storeApi } = makeStoreApi();

    await run(storeApi);

    // Always counts an uncounted repo, even with a conflict.
    expect(loreRepositoryCount).toHaveBeenCalledWith({
      repositoryPath: REPO_PATH,
      repositoryId: REPO_ID,
    });
    // Persists the count so future loads skip it.
    expect(setRepositoryFileCount).toHaveBeenCalledWith({
      repositoryPath: REPO_PATH,
      fileCount: THRESHOLD + 1,
    });
    // Large repo classified: "Scan now" banner surfaced.
    expect(setRepositoryScanState).toHaveBeenCalledWith({
      repositoryPath: REPO_PATH,
      scanState: "unscanned",
    });
    // Never auto-scans (would strip flagConflict).
    expect(loreRepositoryScan).not.toHaveBeenCalled();
  });

  it("first open, small repo WITH conflict: counts and persists but does NOT scan", async () => {
    setSelectedRepository({
      fileCount: undefined,
      statusFiles: [{ flagConflict: true }] as never,
    });
    countResult.files = 5;
    const { storeApi } = makeStoreApi();

    await run(storeApi);

    expect(loreRepositoryCount).toHaveBeenCalled();
    expect(setRepositoryFileCount).toHaveBeenCalledWith({
      repositoryPath: REPO_PATH,
      fileCount: 5,
    });
    // Small repo would normally auto-scan; suppressed by the conflict.
    expect(loreRepositoryScan).not.toHaveBeenCalled();
  });

  it("first open, small repo NO conflict: counts and auto-scans (unchanged)", async () => {
    setSelectedRepository({ fileCount: undefined, statusFiles: [] });
    countResult.files = 5;
    const { storeApi } = makeStoreApi();

    await run(storeApi);

    expect(setRepositoryFileCount).toHaveBeenCalledWith({
      repositoryPath: REPO_PATH,
      fileCount: 5,
    });
    expect(loreRepositoryScan).toHaveBeenCalledWith({
      reason: "after-count",
      repositoryPath: REPO_PATH,
      repositoryId: REPO_ID,
    });
  });

  it("known large repo WITH conflict: marks unscanned, no count, no scan", async () => {
    setSelectedRepository({
      fileCount: THRESHOLD + 1,
      scanState: "unscanned",
      statusFiles: [{ flagConflict: true }] as never,
    });
    const { storeApi } = makeStoreApi();

    await run(storeApi);

    expect(loreRepositoryCount).not.toHaveBeenCalled();
    expect(setRepositoryScanState).toHaveBeenCalledWith({
      repositoryPath: REPO_PATH,
      scanState: "unscanned",
    });
    expect(loreRepositoryScan).not.toHaveBeenCalled();
  });

  it("known small repo NO conflict: auto-scans (unchanged)", async () => {
    setSelectedRepository({ fileCount: 5, statusFiles: [] });
    const { storeApi } = makeStoreApi();

    await run(storeApi);

    expect(loreRepositoryCount).not.toHaveBeenCalled();
    expect(loreRepositoryScan).toHaveBeenCalledWith({
      reason: "repository-open",
      repositoryPath: REPO_PATH,
      repositoryId: REPO_ID,
    });
  });

  it("refresh load records the scan state the scan was started from", async () => {
    setSelectedRepository({
      fileCount: 5,
      scanState: "scanning",
      statusFiles: [],
    });
    const { storeApi } = makeStoreApi();

    await run(storeApi, { statusArgs: { staged: true, checkDirty: true } });

    expect(loreRepositoryScan).toHaveBeenCalledWith({
      reason: "repository-refresh (was scanning)",
      repositoryPath: REPO_PATH,
      repositoryId: REPO_ID,
    });
  });

  it("known small repo WITH conflict: does NOT scan", async () => {
    setSelectedRepository({
      fileCount: 5,
      statusFiles: [{ flagConflict: true }] as never,
    });
    const { storeApi } = makeStoreApi();

    await run(storeApi);

    expect(loreRepositoryScan).not.toHaveBeenCalled();
  });

  it("non-activating load (import) is a no-op", async () => {
    setSelectedRepository({ fileCount: undefined, statusFiles: [] });
    const { storeApi } = makeStoreApi();

    await run(storeApi, { activate: false });

    expect(loreRepositoryCount).not.toHaveBeenCalled();
    expect(loreRepositoryScan).not.toHaveBeenCalled();
    expect(setRepositoryScanState).not.toHaveBeenCalled();
  });
});
