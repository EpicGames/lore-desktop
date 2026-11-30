// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Tests for the fs-watcher status read. The watcher never refreshes the
// branch list: branchListMiddleware decides that independently by diffing the
// current-branch id, which an fs change leaves unchanged.
//
// @vitest-environment jsdom

import {
  __resetRunningScansForTests,
  trackRunningScan,
} from "@renderer/utils/runningScans";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { filesTreeListDirectories } from "../../actions/filesTreeListDirectories";
import { filesTreeLoadFile } from "../../actions/filesTreeLoadFile";
import { loreLoadRepository } from "../../actions/loreLoadRepository";
import { loreMarkDirty } from "../../actions/loreMarkDirty";
import { loreRepositoryScan } from "../../actions/loreRepositoryScan";
import { markFileAsResolved } from "../../actions/markFileAsResolved";
import { fileTreeSelectedPathSelector } from "../../selectors/fileTreeSelectedPathSelector";
import { lastLoadedRepositorySelector } from "../../selectors/lastLoadedRepositorySelector";
import { invalidateFiles } from "../../slices/filesTreeSlice";
import { repositoryFsMiddleware } from "../repositoryFsMiddleware";

import type { AppDispatch, RootState } from "../../store";
import type { MiddlewareAPI } from "@reduxjs/toolkit";

vi.mock("../../actions/loreLoadRepository", () => ({
  // The middleware's flush trigger needs the fulfilled/rejected matchers.
  loreLoadRepository: Object.assign(
    vi.fn((arg) => ({ type: "lore/loadRepository/mock", arg })),
    {
      fulfilled: {
        match: (a: { type?: string }) =>
          a?.type === "lore/loadRepository/fulfilled",
      },
      rejected: {
        match: (a: { type?: string }) =>
          a?.type === "lore/loadRepository/rejected",
      },
    }
  ),
}));

vi.mock("../../actions/applyRepositoryView", () => ({
  // Same reasoning as loreLoadRepository's mock above: the flush trigger
  // needs the fulfilled/rejected matchers.
  reconcileAppliedRepositoryView: Object.assign(
    vi.fn((arg) => ({ type: "lore/reconcileAppliedRepositoryView/mock", arg })),
    {
      fulfilled: {
        match: (a: { type?: string }) =>
          a?.type === "lore/reconcileAppliedRepositoryView/fulfilled",
      },
      rejected: {
        match: (a: { type?: string }) =>
          a?.type === "lore/reconcileAppliedRepositoryView/rejected",
      },
    }
  ),
}));

vi.mock("../../actions/markFileAsResolved", () => ({
  markFileAsResolved: vi.fn((arg) => ({
    type: "submitFlow/markFileAsResolved/mock",
    arg,
  })),
}));

vi.mock("../../actions/loreMarkDirty", () => ({
  loreMarkDirty: vi.fn((arg) => ({ type: "lore/markDirty/mock", arg })),
}));

vi.mock("../../actions/loreRepositoryScan", () => ({
  loreRepositoryScan: vi.fn((arg) => ({
    type: "lore/repositoryScan/mock",
    arg,
  })),
}));

vi.mock("../../selectors/lastLoadedRepositorySelector", () => ({
  lastLoadedRepositorySelector: vi.fn(),
}));

vi.mock("../../actions/filesTreeListDirectories", () => ({
  filesTreeListDirectories: vi.fn((arg) => ({
    type: "filesTree/listDirectories/mock",
    arg,
  })),
}));

vi.mock("../../actions/filesTreeLoadFile", () => ({
  filesTreeLoadFile: vi.fn((arg) => ({ type: "filesTree/loadFile/mock", arg })),
}));

vi.mock("../../selectors/fileTreeSelectedPathSelector", () => ({
  fileTreeSelectedPathSelector: vi.fn(() => ""),
}));

vi.mock("../../slices/filesTreeSlice", () => ({
  invalidateFiles: vi.fn((arg) => ({
    type: "filesTree/invalidateFiles/mock",
    arg,
  })),
}));

// dispatch returns an unwrap-able resolved promise: the middleware awaits
// loreMarkDirty().unwrap() before the status read.
function makeStoreApi(
  flags: {
    isSwitchingBranch?: boolean;
    isMergingBranch?: boolean;
    isCommitting?: boolean;
    isSyncing?: boolean;
    submitFlow?: Record<string, unknown>;
  } = {}
) {
  const dispatch = vi.fn(() => ({ unwrap: () => Promise.resolve() }));
  const storeApi = {
    getState: vi.fn(
      () =>
        ({
          branches: {
            isSwitchingBranch: flags.isSwitchingBranch ?? false,
            isMergingBranch: flags.isMergingBranch ?? false,
          },
          revisions: {
            isCommitting: flags.isCommitting ?? false,
            isSyncing: flags.isSyncing ?? false,
          },
          submitFlow: flags.submitFlow ?? {},
        }) as unknown as RootState
    ),
    dispatch,
  } as unknown as MiddlewareAPI<AppDispatch, RootState>;
  return { storeApi, dispatch };
}

type FsChangeCallback = (
  ipcEvent: unknown,
  changes: { added: string[]; deleted: string[]; modified: string[] }
) => Promise<void> | void;

function install(storeApi: MiddlewareAPI<AppDispatch, RootState>) {
  let captured: FsChangeCallback | undefined;
  (window as unknown as { api: { onRepositoryFsChange: unknown } }).api = {
    onRepositoryFsChange: (cb: FsChangeCallback) => {
      captured = cb;
    },
  };
  const next = vi.fn((a) => a);
  const handler = repositoryFsMiddleware(storeApi)(next);
  return { fsCallback: () => captured!, handler };
}

const aChange = {
  added: ["/repo/a.txt"],
  deleted: [] as string[],
  modified: [] as string[],
};

describe("repositoryFsMiddleware", () => {
  beforeEach(() => {
    __resetRunningScansForTests();
    vi.clearAllMocks();
    mockRepository();
  });

  function mockRepository(overrides: Record<string, unknown> = {}) {
    vi.mocked(lastLoadedRepositorySelector).mockReturnValue({
      id: "repo-1",
      repositoryPath: "/repo",
      statusRevision: { revisionLocal: "hash-1" },
      statusFiles: [],
      fileCount: 100,
      lastScannedAt: 1_700_000_000_000,
      ...overrides,
    } as unknown as ReturnType<typeof lastLoadedRepositorySelector>);
  }

  it("marks changed files dirty and reads status on a file change", async () => {
    const { storeApi } = makeStoreApi();
    const { fsCallback } = install(storeApi);

    await fsCallback()(null, aChange);

    expect(loreMarkDirty).toHaveBeenCalled();
    expect(loreLoadRepository).toHaveBeenCalledWith({
      path: "/repo",
      statusArgs: { staged: true, checkDirty: true },
    });
  });

  it("re-lists the tree and reloads the open file without waiting for markDirty", async () => {
    vi.mocked(fileTreeSelectedPathSelector).mockReturnValueOnce("/a.txt");
    const { storeApi, dispatch } = makeStoreApi();
    dispatch.mockImplementation(((action: { type?: string }) =>
      action?.type === "lore/markDirty/mock"
        ? { unwrap: () => new Promise(() => {}) }
        : { unwrap: () => Promise.resolve() }) as never);
    const { fsCallback } = install(storeApi);

    void fsCallback()(null, aChange);
    await Promise.resolve();

    expect(filesTreeListDirectories).toHaveBeenCalledWith({
      hashId: "hash-1",
      paths: ["/"],
    });
    expect(filesTreeLoadFile).toHaveBeenCalledWith(
      expect.objectContaining({ hashId: "hash-1", path: "/a.txt" })
    );
    expect(loreLoadRepository).not.toHaveBeenCalled();
  });

  it("suppresses the watcher read but still stales the cache during a branch switch", async () => {
    const { storeApi } = makeStoreApi({ isSwitchingBranch: true });
    const { fsCallback } = install(storeApi);

    await fsCallback()(null, aChange);

    expect(loreMarkDirty).not.toHaveBeenCalled();
    expect(loreLoadRepository).not.toHaveBeenCalled();
    // This batch is never re-delivered — see the middleware's stale-first note.
    expect(invalidateFiles).toHaveBeenCalledWith({
      hashId: "hash-1",
      paths: ["/a.txt"],
    });
  });

  it.each([
    { flag: "isMergingBranch" as const, label: "merge" },
    { flag: "isCommitting" as const, label: "commit" },
    { flag: "isSyncing" as const, label: "sync" },
  ])("suppresses the watcher read during a $label", async ({ flag }) => {
    const { storeApi } = makeStoreApi({ [flag]: true });
    const { fsCallback } = install(storeApi);

    await fsCallback()(null, aChange);

    expect(loreMarkDirty).not.toHaveBeenCalled();
    expect(loreLoadRepository).not.toHaveBeenCalled();
    expect(invalidateFiles).toHaveBeenCalledWith({
      hashId: "hash-1",
      paths: ["/a.txt"],
    });
  });

  it("suppresses the watcher read during the active repository's own view-apply reconciliation", async () => {
    mockRepository({ reconcilingCount: 1 });
    const { storeApi } = makeStoreApi();
    const { fsCallback } = install(storeApi);

    await fsCallback()(null, aChange);

    expect(loreMarkDirty).not.toHaveBeenCalled();
    expect(loreLoadRepository).not.toHaveBeenCalled();
    expect(invalidateFiles).toHaveBeenCalledWith({
      hashId: "hash-1",
      paths: ["/a.txt"],
    });
  });

  // reconcileAppliedRepositoryView.pending/.fulfilled/.rejected flip this per
  // repository in repositoriesSlice, so it's scoped to whichever repository
  // lastLoadedRepositorySelector currently resolves to — a different
  // repository's own reconciliation (reconcilingCount 0 on this one)
  // must not hold back this repository's watcher.
  it("does not suppress the watcher read when a different repository is reconciling", async () => {
    mockRepository({ reconcilingCount: 0 });
    const { storeApi } = makeStoreApi();
    const { fsCallback } = install(storeApi);

    await fsCallback()(null, aChange);

    expect(loreMarkDirty).toHaveBeenCalled();
  });

  // Buffered batches flush only after a repo-wide checkDirty read settles: a
  // mid-operation external edit must still get marked dirty, and flushing on
  // the terminal action itself would race the authoritative read.
  describe("suppressed batch flush", () => {
    const repoWideReadSettled = {
      type: "lore/loadRepository/fulfilled",
      meta: { arg: { statusArgs: { staged: true, checkDirty: true } } },
    };

    it("marks buffered paths dirty and re-reads once the post-op read settles", async () => {
      const flags = { isCommitting: true };
      const { storeApi } = makeStoreApi(flags);
      const { fsCallback, handler } = install(storeApi);

      await fsCallback()(null, aChange);
      expect(loreMarkDirty).not.toHaveBeenCalled();

      flags.isCommitting = false;
      handler(repoWideReadSettled);

      await vi.waitFor(() => {
        expect(loreMarkDirty).toHaveBeenCalledWith({
          repositoryPath: "/repo",
          paths: ["/repo/a.txt"],
        });
        expect(loreLoadRepository).toHaveBeenCalledWith({
          path: "/repo",
          statusArgs: { staged: true, checkDirty: true },
        });
      });
    });

    it("also flushes when the post-op read rejects", async () => {
      const flags = { isSyncing: true };
      const { storeApi } = makeStoreApi(flags);
      const { fsCallback, handler } = install(storeApi);

      await fsCallback()(null, aChange);

      flags.isSyncing = false;
      handler({
        type: "lore/loadRepository/rejected",
        meta: { arg: { statusArgs: { staged: true, checkDirty: true } } },
      });

      await vi.waitFor(() => expect(loreMarkDirty).toHaveBeenCalled());
    });

    // isSyncing alone would flush too early: it clears the moment
    // revisionSync resolves, before the view-apply's own rescan (tracked by
    // the active repository's own reconcilingCount) even starts — see
    // applyRepositoryView.ts.
    it("also flushes once a view-apply's post-sync reconciliation settles", async () => {
      mockRepository({ reconcilingCount: 1 });
      const { storeApi } = makeStoreApi();
      const { fsCallback, handler } = install(storeApi);

      await fsCallback()(null, aChange);
      expect(loreMarkDirty).not.toHaveBeenCalled();

      mockRepository({ reconcilingCount: 0 });
      handler({ type: "lore/reconcileAppliedRepositoryView/fulfilled" });

      await vi.waitFor(() => {
        expect(loreMarkDirty).toHaveBeenCalledWith({
          repositoryPath: "/repo",
          paths: ["/repo/a.txt"],
        });
        expect(loreLoadRepository).toHaveBeenCalledWith({
          path: "/repo",
          statusArgs: { staged: true, checkDirty: true },
        });
      });
    });

    it("also flushes when the view-apply reconciliation rejects", async () => {
      mockRepository({ reconcilingCount: 1 });
      const { storeApi } = makeStoreApi();
      const { fsCallback, handler } = install(storeApi);

      await fsCallback()(null, aChange);

      mockRepository({ reconcilingCount: 0 });
      handler({ type: "lore/reconcileAppliedRepositoryView/rejected" });

      await vi.waitFor(() => expect(loreMarkDirty).toHaveBeenCalled());
    });

    it("coalesces batches arriving across the operation", async () => {
      const flags = { isMergingBranch: true };
      const { storeApi } = makeStoreApi(flags);
      const { fsCallback, handler } = install(storeApi);

      await fsCallback()(null, aChange);
      await fsCallback()(null, {
        added: [],
        deleted: [],
        modified: ["/repo/b.txt"],
      });

      flags.isMergingBranch = false;
      handler(repoWideReadSettled);

      await vi.waitFor(() =>
        expect(loreMarkDirty).toHaveBeenCalledWith({
          repositoryPath: "/repo",
          paths: ["/repo/a.txt", "/repo/b.txt"],
        })
      );
    });

    it("retains the buffer while an operation flag is still set", async () => {
      const flags = { isCommitting: true };
      const { storeApi } = makeStoreApi(flags);
      const { fsCallback, handler } = install(storeApi);

      await fsCallback()(null, aChange);
      handler(repoWideReadSettled);
      // Give a would-be flush its microtasks before asserting nothing ran.
      await Promise.resolve();
      expect(loreMarkDirty).not.toHaveBeenCalled();

      flags.isCommitting = false;
      handler(repoWideReadSettled);
      await vi.waitFor(() => expect(loreMarkDirty).toHaveBeenCalled());
    });

    it("does not flush on scoped or non-checkDirty read completions", async () => {
      const flags = { isCommitting: true };
      const { storeApi } = makeStoreApi(flags);
      const { fsCallback, handler } = install(storeApi);

      await fsCallback()(null, aChange);
      flags.isCommitting = false;

      handler({
        type: "lore/loadRepository/fulfilled",
        meta: { arg: { statusArgs: { staged: true } } },
      });
      handler({
        type: "lore/loadRepository/fulfilled",
        meta: {
          arg: {
            statusArgs: { staged: true, checkDirty: true, paths: ["/a.txt"] },
          },
        },
      });
      await Promise.resolve();

      expect(loreMarkDirty).not.toHaveBeenCalled();
    });

    it("drops the buffer when the loaded repository changed", async () => {
      const flags = { isCommitting: true };
      const { storeApi } = makeStoreApi(flags);
      const { fsCallback, handler } = install(storeApi);

      await fsCallback()(null, aChange);

      mockRepository({ repositoryPath: "/other" });
      flags.isCommitting = false;
      handler(repoWideReadSettled);
      await Promise.resolve();

      expect(loreMarkDirty).not.toHaveBeenCalled();
      expect(loreLoadRepository).not.toHaveBeenCalled();
    });

    it("flushes a buffered ignore-file edit as a full rescan", async () => {
      const flags = { isSyncing: true };
      const { storeApi } = makeStoreApi(flags);
      const { fsCallback, handler } = install(storeApi);

      await fsCallback()(null, {
        added: [],
        deleted: [],
        modified: ["/repo/.loreignore"],
      });
      expect(loreRepositoryScan).not.toHaveBeenCalled();

      flags.isSyncing = false;
      handler(repoWideReadSettled);

      await vi.waitFor(() =>
        expect(loreRepositoryScan).toHaveBeenCalledWith({
          reason: "ignore-change",
          repositoryPath: "/repo",
          repositoryId: "repo-1",
        })
      );
    });

    it("does not rescan on flush when the operation ended in conflicts", async () => {
      const flags = { isMergingBranch: true };
      const { storeApi } = makeStoreApi(flags);
      const { fsCallback, handler } = install(storeApi);

      await fsCallback()(null, {
        added: [],
        deleted: [],
        modified: ["/repo/.loreignore"],
      });

      // The merge left conflicts; scan would strip flagConflict.
      mockRepository({ statusFiles: [{ flagConflict: true }] });
      flags.isMergingBranch = false;
      handler(repoWideReadSettled);

      // The dirty-mark and read still flush; only the rescan is gated.
      await vi.waitFor(() => expect(loreMarkDirty).toHaveBeenCalled());
      expect(loreRepositoryScan).not.toHaveBeenCalled();
    });

    it("skips the follow-up read when the flush markDirty fails", async () => {
      const flags = { isCommitting: true };
      const dispatch = vi.fn((action: { type?: string }) => {
        if (action?.type === "lore/markDirty/mock") {
          return { unwrap: () => Promise.reject(new Error("fail")) };
        }
        return { unwrap: () => Promise.resolve() };
      });
      const storeApi = {
        getState: vi.fn(
          () =>
            ({
              branches: {
                isSwitchingBranch: false,
                isMergingBranch: false,
              },
              revisions: {
                isCommitting: flags.isCommitting,
                isSyncing: false,
              },
              submitFlow: {},
            }) as unknown as RootState
        ),
        dispatch,
      } as unknown as MiddlewareAPI<AppDispatch, RootState>;
      const { fsCallback, handler } = install(storeApi);

      await fsCallback()(null, aChange);

      flags.isCommitting = false;
      handler(repoWideReadSettled);

      await vi.waitFor(() =>
        expect(dispatch).toHaveBeenCalledWith(
          expect.objectContaining({
            type: expect.stringContaining("addAlertBanner"),
          })
        )
      );
      expect(loreLoadRepository).not.toHaveBeenCalled();
    });

    it("skips the follow-up read when a new operation started during the flush markDirty", async () => {
      const flags = { isCommitting: true };
      let resolveMarkDirty!: () => void;
      const dispatch = vi.fn((action: { type?: string }) => {
        if (action?.type === "lore/markDirty/mock") {
          return {
            unwrap: () =>
              new Promise<void>((r) => {
                resolveMarkDirty = r;
              }),
          };
        }
        return { unwrap: () => Promise.resolve() };
      });
      const storeApi = {
        getState: vi.fn(
          () =>
            ({
              branches: {
                isSwitchingBranch: false,
                isMergingBranch: false,
              },
              revisions: {
                isCommitting: flags.isCommitting,
                isSyncing: false,
              },
              submitFlow: {},
            }) as unknown as RootState
        ),
        dispatch,
      } as unknown as MiddlewareAPI<AppDispatch, RootState>;
      const { fsCallback, handler } = install(storeApi);

      await fsCallback()(null, aChange);

      flags.isCommitting = false;
      handler(repoWideReadSettled);
      await vi.waitFor(() => expect(loreMarkDirty).toHaveBeenCalled());

      // A new commit begins before markDirty lands; its own terminal
      // checkDirty refresh covers the just-marked paths.
      flags.isCommitting = true;
      resolveMarkDirty();
      await Promise.resolve();
      await Promise.resolve();

      expect(loreLoadRepository).not.toHaveBeenCalled();
    });
  });

  // The watcher is the cache guard's only invalidation source.
  describe("cache invalidation on fs change", () => {
    it("stales cached entries for all changed paths, normalized to repo-relative", async () => {
      const { storeApi } = makeStoreApi();
      const { fsCallback } = install(storeApi);

      await fsCallback()(null, {
        added: ["/repo/new.txt"],
        deleted: ["/repo/gone.txt"],
        modified: ["/repo/src/changed.txt"],
      });

      expect(invalidateFiles).toHaveBeenCalledWith({
        hashId: "hash-1",
        paths: ["/new.txt", "/src/changed.txt", "/gone.txt"],
      });
    });

    it("drops the outside-the-repo fallback path instead of staling '/'", async () => {
      const { storeApi } = makeStoreApi();
      const { fsCallback } = install(storeApi);

      await fsCallback()(null, {
        added: ["/elsewhere/out.txt"],
        deleted: [],
        modified: [],
      });

      expect(invalidateFiles).not.toHaveBeenCalled();
    });

    it("invalidates even when the status read setup fails later", async () => {
      // The invalidation must precede the markDirty await, or its rejection
      // would leave changed entries trusted.
      const dispatch = vi.fn((action: { type?: string }) => {
        if (action?.type === "lore/markDirty/mock") {
          return { unwrap: () => Promise.reject(new Error("fail")) };
        }
        return { unwrap: () => Promise.resolve() };
      });
      const storeApi = {
        getState: vi.fn(
          () =>
            ({
              branches: { isSwitchingBranch: false, isMergingBranch: false },
              revisions: { isCommitting: false, isSyncing: false },
              submitFlow: {},
            }) as unknown as RootState
        ),
        dispatch,
      } as unknown as MiddlewareAPI<AppDispatch, RootState>;
      const { fsCallback } = install(storeApi);

      await fsCallback()(null, aChange);

      expect(invalidateFiles).toHaveBeenCalledWith({
        hashId: "hash-1",
        paths: ["/a.txt"],
      });
      expect(loreLoadRepository).not.toHaveBeenCalled();
    });
  });

  // Ignore-file edits need a full scan: un-ignored files didn't change on
  // disk, so the incremental checkDirty read never visits them.
  describe("ignore-file changes", () => {
    const ignoreChange = {
      added: [] as string[],
      deleted: [] as string[],
      modified: ["/repo/.loreignore"],
    };

    it("dispatches a full scan when an ignore file changes on a small repo", async () => {
      const { storeApi } = makeStoreApi();
      const { fsCallback } = install(storeApi);

      await fsCallback()(null, ignoreChange);

      expect(loreRepositoryScan).toHaveBeenCalledWith({
        reason: "ignore-change",
        repositoryPath: "/repo",
        repositoryId: "repo-1",
      });
    });

    it("also scans for a nested .urcignore change", async () => {
      const { storeApi } = makeStoreApi();
      const { fsCallback } = install(storeApi);

      await fsCallback()(null, {
        added: [] as string[],
        deleted: ["/repo/packages/lib/.urcignore"],
        modified: [] as string[],
      });

      expect(loreRepositoryScan).toHaveBeenCalled();
    });

    it("does not scan on regular file changes", async () => {
      const { storeApi } = makeStoreApi();
      const { fsCallback } = install(storeApi);

      await fsCallback()(null, aChange);

      expect(loreRepositoryScan).not.toHaveBeenCalled();
    });

    it("does not scan repos that were never scanned (nothing stale to fix)", async () => {
      mockRepository({ lastScannedAt: undefined });
      const { storeApi } = makeStoreApi();
      const { fsCallback } = install(storeApi);

      await fsCallback()(null, ignoreChange);

      expect(loreRepositoryScan).not.toHaveBeenCalled();
      // The incremental read still runs.
      expect(loreLoadRepository).toHaveBeenCalled();
    });

    it("scans large repos when previously scanned (staleness is possible)", async () => {
      mockRepository({ fileCount: 1_500_000 });
      const { storeApi } = makeStoreApi();
      const { fsCallback } = install(storeApi);

      await fsCallback()(null, ignoreChange);

      expect(loreRepositoryScan).toHaveBeenCalled();
    });

    it("coalesces an edit arriving mid-scan into one follow-up scan", async () => {
      let resolveScan!: () => void;
      const scanPromise = new Promise<void>((r) => {
        resolveScan = r;
      });
      // Scan dispatches stay pending until resolveScan; everything else
      // resolves immediately.
      const dispatch = vi.fn((action: { type?: string }) => {
        if (action?.type === "lore/repositoryScan/mock") return scanPromise;
        return { unwrap: () => Promise.resolve() };
      });
      const storeApi = {
        getState: vi.fn(
          () =>
            ({
              branches: { isSwitchingBranch: false, isMergingBranch: false },
              revisions: { isCommitting: false, isSyncing: false },
              submitFlow: {},
            }) as unknown as RootState
        ),
        dispatch,
      } as unknown as MiddlewareAPI<AppDispatch, RootState>;
      const { fsCallback } = install(storeApi);

      await fsCallback()(null, ignoreChange);
      await fsCallback()(null, ignoreChange);
      await fsCallback()(null, ignoreChange);
      expect(loreRepositoryScan).toHaveBeenCalledTimes(1);

      resolveScan();
      await vi.waitFor(() =>
        expect(loreRepositoryScan).toHaveBeenCalledTimes(2)
      );
    });

    it("waits for a scan started elsewhere before rescanning", async () => {
      const endAutoScan = trackRunningScan("/repo");
      const { storeApi } = makeStoreApi();
      const { fsCallback } = install(storeApi);

      await fsCallback()(null, ignoreChange);
      await new Promise((r) => setTimeout(r, 0));
      expect(loreRepositoryScan).not.toHaveBeenCalled();

      endAutoScan();
      await vi.waitFor(() =>
        expect(loreRepositoryScan).toHaveBeenCalledTimes(1)
      );
    });

    it("does not scan while a conflict is present (scan strips flagConflict)", async () => {
      mockRepository({ statusFiles: [{ flagConflict: true }] });
      const { storeApi } = makeStoreApi();
      const { fsCallback } = install(storeApi);

      await fsCallback()(null, ignoreChange);

      expect(loreRepositoryScan).not.toHaveBeenCalled();
    });
  });

  // Watcher paths use native separators while repositoryPath is the unresolved
  // CLI argument; a prefix chop that doesn't normalise both sides silently
  // resolves every change to the repo root.
  describe("resolving watcher paths against the repository root", () => {
    // All affected directories are now refreshed in a single bulk dispatch,
    // so the assertion reads the one payload's path list.
    const listedPaths = () =>
      vi
        .mocked(filesTreeListDirectories)
        .mock.calls.flatMap(([arg]) => arg.paths);

    const runAdd = async (repositoryPath: string, added: string[]) => {
      mockRepository({ repositoryPath });
      const { storeApi } = makeStoreApi();
      const { fsCallback } = install(storeApi);
      await fsCallback()(null, { added, deleted: [], modified: [] });
    };

    it("refreshes the directory that changed, not the root", async () => {
      await runAdd("/repo", ["/repo/src/a.txt"]);

      expect(listedPaths()).toEqual(["/src"]);
    });

    it("tolerates a trailing separator on the repository path", async () => {
      await runAdd("/repo/", ["/repo/src/a.txt"]);

      expect(listedPaths()).toEqual(["/src"]);
    });

    it("handles Windows paths when both sides use backslashes", async () => {
      await runAdd("C:\\work\\repo", ["C:\\work\\repo\\src\\a.txt"]);

      expect(listedPaths()).toEqual(["/src"]);
    });

    // Needs a two-level path: only interior separators can survive the chop
    // un-normalised ("/src\lib").
    it("converts interior separators in a nested Windows path", async () => {
      await runAdd("C:\\work\\repo", ["C:\\work\\repo\\src\\lib\\a.txt"]);

      expect(listedPaths()).toEqual(["/src/lib"]);
    });

    it("reloads a nested open file on Windows", async () => {
      vi.mocked(fileTreeSelectedPathSelector).mockReturnValue("/src/lib/a.txt");
      await runAdd("C:\\work\\repo", ["C:\\work\\repo\\src\\lib\\a.txt"]);

      expect(filesTreeLoadFile).toHaveBeenCalledWith(
        expect.objectContaining({ path: "/src/lib/a.txt" })
      );
      vi.mocked(fileTreeSelectedPathSelector).mockReturnValue("");
    });

    // The regression: a forward-slash repository root against the watcher's
    // backslash paths used to fail startsWith and collapse to "/".
    it("handles a forward-slash repository root with backslash watcher paths", async () => {
      await runAdd("C:/work/repo", ["C:\\work\\repo\\src\\a.txt"]);

      expect(listedPaths()).toEqual(["/src"]);
    });

    it("falls back to the root for a path outside the repository", async () => {
      await runAdd("/repo", ["/repo-other/src/a.txt"]);

      expect(listedPaths()).toEqual(["/"]);
    });

    it("reloads the open file when it is the one that changed", async () => {
      vi.mocked(fileTreeSelectedPathSelector).mockReturnValue("/src/a.txt");
      await runAdd("C:/work/repo", ["C:\\work\\repo\\src\\a.txt"]);

      expect(filesTreeLoadFile).toHaveBeenCalledWith(
        expect.objectContaining({ path: "/src/a.txt" })
      );
      vi.mocked(fileTreeSelectedPathSelector).mockReturnValue("");
    });

    it("does not reload a file that is not the open one", async () => {
      vi.mocked(fileTreeSelectedPathSelector).mockReturnValue("/src/other.txt");
      await runAdd("/repo", ["/repo/src/a.txt"]);

      expect(filesTreeLoadFile).not.toHaveBeenCalled();
      vi.mocked(fileTreeSelectedPathSelector).mockReturnValue("");
    });
  });

  // ref 21443: resolving conflicts externally (`lore branch merge resolve`)
  // clears flagConflictUnresolved without going through the app's own resolve
  // actions, so blockConflictResolutions/conflictOriginalContents are left
  // stale and the Result panel keeps rendering the file as unresolved even
  // though the sidebar (driven by live status) shows it resolved.
  describe("reconciling a conflict resolved outside the app", () => {
    afterEach(() => {
      vi.mocked(fileTreeSelectedPathSelector).mockReturnValue("");
    });

    it("re-syncs the open conflict file once status reports it resolved", async () => {
      vi.mocked(fileTreeSelectedPathSelector).mockReturnValue("/a.txt");
      mockRepository({
        statusFiles: [
          { path: "a.txt", flagConflict: true, flagConflictUnresolved: false },
        ],
      });
      const { storeApi } = makeStoreApi({
        submitFlow: {
          conflictOriginalContents: { "repo-1": { "a.txt": "<<<<<<< ours\n" } },
          conflictInitialized: {},
          conflictResolutions: {},
        },
      });
      const { fsCallback } = install(storeApi);

      await fsCallback()(null, aChange);
      await vi.waitFor(() =>
        expect(markFileAsResolved).toHaveBeenCalledWith({
          repositoryId: "repo-1",
          filePath: "a.txt",
        })
      );
    });

    it("does not re-sync a conflict file that is still unresolved on disk", async () => {
      vi.mocked(fileTreeSelectedPathSelector).mockReturnValue("/a.txt");
      mockRepository({
        statusFiles: [
          { path: "a.txt", flagConflict: true, flagConflictUnresolved: true },
        ],
      });
      const { storeApi } = makeStoreApi({
        submitFlow: {
          conflictOriginalContents: { "repo-1": { "a.txt": "<<<<<<< ours\n" } },
          conflictInitialized: {},
          conflictResolutions: {},
        },
      });
      const { fsCallback } = install(storeApi);

      await fsCallback()(null, aChange);
      // Flush any pending microtasks from the status-reload chain.
      await Promise.resolve();
      await Promise.resolve();

      expect(markFileAsResolved).not.toHaveBeenCalled();
    });

    it("does not re-sync a file the app already resolved itself", async () => {
      vi.mocked(fileTreeSelectedPathSelector).mockReturnValue("/a.txt");
      mockRepository({
        statusFiles: [
          { path: "a.txt", flagConflict: true, flagConflictUnresolved: false },
        ],
      });
      const { storeApi } = makeStoreApi({
        submitFlow: {
          conflictOriginalContents: { "repo-1": { "a.txt": "<<<<<<< ours\n" } },
          conflictInitialized: {},
          conflictResolutions: { "repo-1": { "a.txt": "manual" } },
        },
      });
      const { fsCallback } = install(storeApi);

      await fsCallback()(null, aChange);
      await Promise.resolve();
      await Promise.resolve();

      expect(markFileAsResolved).not.toHaveBeenCalled();
    });

    it("does not re-sync a file that is not open in the resolve UI", async () => {
      vi.mocked(fileTreeSelectedPathSelector).mockReturnValue("/other.txt");
      mockRepository({
        statusFiles: [
          { path: "a.txt", flagConflict: true, flagConflictUnresolved: false },
        ],
      });
      const { storeApi } = makeStoreApi({
        submitFlow: {
          conflictOriginalContents: {},
          conflictInitialized: {},
          conflictResolutions: {},
        },
      });
      const { fsCallback } = install(storeApi);

      await fsCallback()(null, aChange);
      await Promise.resolve();
      await Promise.resolve();

      expect(markFileAsResolved).not.toHaveBeenCalled();
    });
  });
});
