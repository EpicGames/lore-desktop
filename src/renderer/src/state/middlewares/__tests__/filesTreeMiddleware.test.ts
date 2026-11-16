// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// LOCATION_CHANGE cache guard: revisiting a loaded (revision, path) must
// issue zero filesTreeLoadFile dispatches and emit
// filesTreeFileOpenedFromCache instead so plugins still see the open.
//
// @vitest-environment jsdom

import {
  buildConflictsUrl,
  buildFileBrowserUrl,
} from "@renderer/utils/urlHelpers";
import { LOCATION_CHANGE, replace } from "redux-first-history";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { filesTreeLoadFile } from "../../actions/filesTreeLoadFile";
import { filesTreeLoadFileMetadata } from "../../actions/filesTreeLoadFileMetadata";
import { initConflictFile } from "../../actions/initConflictFile";
import { lastLoadedRepositorySelector } from "../../selectors/lastLoadedRepositorySelector";
import {
  filesTreeFileOpenedFromCache,
  invalidateFiles,
  pruneFilesTree,
} from "../../slices/filesTreeSlice";
import { filesTreeMiddleware } from "../filesTreeMiddleware";

import type { IInitialStateType } from "../../slices/filesTreeSlice";
import type { AppDispatch, RootState } from "../../store";
import type { MiddlewareAPI } from "@reduxjs/toolkit";

vi.mock("../../actions/filesTreeListDirectory", () => ({
  filesTreeListDirectory: vi.fn((arg) => ({
    type: "filesTree/listDirectory/mock",
    arg,
  })),
}));

vi.mock("../../actions/filesTreeLoadFile", () => ({
  filesTreeLoadFile: Object.assign(
    vi.fn((arg) => ({ type: "filesTree/loadFile/mock", arg })),
    {
      fulfilled: {
        match: (a: { type?: string }) =>
          a?.type === "filesTree/loadFile/fulfilled",
      },
    }
  ),
  EMPTY_BUFFER: new ArrayBuffer(0),
}));

vi.mock("../../actions/filesTreeLoadFileMetadata", () => ({
  filesTreeLoadFileMetadata: vi.fn((arg) => ({
    type: "filesTree/loadFileMetadata/mock",
    arg,
  })),
}));

vi.mock("../../actions/initConflictFile", () => ({
  initConflictFile: vi.fn((arg) => ({
    type: "submitFlow/initConflictFile/mock",
    arg,
  })),
}));

vi.mock("../../actions/loreLoadRepository", () => ({
  loreLoadRepository: {
    fulfilled: {
      match: (a: { type?: string }) =>
        a?.type === "lore/loadRepository/fulfilled",
    },
  },
}));

vi.mock("../../actions/loreRevisionSync", () => ({
  loreRevisionSync: {
    fulfilled: {
      match: (a: { type?: string }) =>
        a?.type === "lore/revisionSync/fulfilled",
    },
  },
}));

vi.mock("../../slices/repositoriesSlice", () => ({
  updateRevisionLocal: {
    match: (a: { type?: string }) =>
      a?.type === "repositoriesSlice/updateRevisionLocal",
  },
}));

vi.mock(
  "../../selectors/lastLoadedRepositorySelector",
  async (importOriginal) => ({
    ...(await importOriginal<Record<string, unknown>>()),
    lastLoadedRepositorySelector: vi.fn(),
  })
);

vi.mock("../../selectors/selectedFileConflictResolvedRowsSelector", () => ({
  selectedFileConflictResolvedRowsSelector: vi.fn(() => null),
}));

const repoId = "repo-1";
const branchName = "main";
const hashId = "hash-1";

const repository = {
  id: repoId,
  repositoryPath: "/repo",
  statusRevision: {
    branchName,
    revisionLocal: hashId,
    revisionMerged: "hash-merged",
  },
  statusFiles: [] as Array<Record<string, unknown>>,
};

const loadedEntry = (overrides: Record<string, unknown> = {}) => ({
  file: { content: new ArrayBuffer(0), byteLength: 0, isBinary: false },
  fileDiffData: null,
  metadata: { timestamp: 1, revisionHash: "r", revisionNumber: 1 },
  isLoading: false,
  isLoaded: true,
  isReloading: false,
  ...overrides,
});

function makeStoreApi({
  pathname,
  files = {},
  staleFiles = {},
  list = { [hashId]: [{ name: "src" }] },
}: {
  pathname: string | null;
  files?: Record<string, Record<string, unknown>>;
  staleFiles?: Record<string, Record<string, true>>;
  list?: Record<string, unknown[]>;
}) {
  // Every dispatch returns an unwrap/abort-able promise so trackFileLoad
  // and unwrap() work for any mock action.
  const dispatch = vi.fn(() => {
    const p = Promise.resolve({});
    return Object.assign(p, {
      unwrap: () => Promise.resolve({ file: { isBinary: false } }),
      abort: vi.fn(),
    });
  });
  const state = {
    router: { location: pathname === null ? null : { pathname } },
    branches: { isSwitchingBranch: false, selectedBranchId: null, list: {} },
    filesTree: { list, files, staleFiles } as unknown as IInitialStateType,
    submitFlow: {
      conflictResolutions: {},
      blockConflictResolutions: {},
      conflictOriginalContents: {},
      conflictInitialized: {},
    },
  } as unknown as RootState;
  const storeApi = {
    getState: vi.fn(() => state),
    dispatch,
  } as unknown as MiddlewareAPI<AppDispatch, RootState>;
  return { storeApi, dispatch, state };
}

const dispatchedTypes = (dispatch: ReturnType<typeof vi.fn>) =>
  dispatch.mock.calls.map(([a]) => (a as { type?: string })?.type);

const cacheOpens = (dispatch: ReturnType<typeof vi.fn>) =>
  dispatch.mock.calls
    .filter(
      ([a]) =>
        (a as { type?: string })?.type === filesTreeFileOpenedFromCache.type
    )
    .map(([a]) => (a as { payload: { path: string } }).payload.path);

async function runLocationChange(
  storeApi: MiddlewareAPI<AppDispatch, RootState>
) {
  const next = vi.fn((a) => a);
  await filesTreeMiddleware(storeApi)(next)({
    type: LOCATION_CHANGE,
    payload: {},
  });
}

describe("filesTreeMiddleware — LOCATION_CHANGE cache guard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(lastLoadedRepositorySelector).mockReturnValue(
      repository as unknown as ReturnType<typeof lastLoadedRepositorySelector>
    );
    repository.statusFiles = [];
  });

  const filePath = "src/a.txt";
  const fileUrl = () => buildFileBrowserUrl(repoId, branchName, filePath);

  describe("normal file", () => {
    it("serves a loaded entry from cache: no load dispatch, open signal emitted", async () => {
      const { storeApi, dispatch } = makeStoreApi({
        pathname: fileUrl(),
        files: { [hashId]: { "/src/a.txt": loadedEntry() } },
      });

      await runLocationChange(storeApi);

      expect(filesTreeLoadFile).not.toHaveBeenCalled();
      expect(cacheOpens(dispatch)).toEqual(["/src/a.txt"]);
    });

    it("loads when there is no cached entry", async () => {
      const { storeApi, dispatch } = makeStoreApi({ pathname: fileUrl() });

      await runLocationChange(storeApi);

      expect(filesTreeLoadFile).toHaveBeenCalledWith(
        expect.objectContaining({ hashId, path: "/src/a.txt" })
      );
      expect(cacheOpens(dispatch)).toEqual([]);
    });

    it("reloads a placeholder left by a pending/rejected/aborted load", async () => {
      const { storeApi } = makeStoreApi({
        pathname: fileUrl(),
        files: { [hashId]: { "/src/a.txt": loadedEntry({ isLoaded: false }) } },
      });

      await runLocationChange(storeApi);

      expect(filesTreeLoadFile).toHaveBeenCalledWith(
        expect.objectContaining({ path: "/src/a.txt" })
      );
    });

    it("reloads a loaded entry that the watcher flagged stale", async () => {
      const { storeApi, dispatch } = makeStoreApi({
        pathname: fileUrl(),
        files: { [hashId]: { "/src/a.txt": loadedEntry() } },
        staleFiles: { [hashId]: { "/src/a.txt": true } },
      });

      await runLocationChange(storeApi);

      expect(filesTreeLoadFile).toHaveBeenCalledWith(
        expect.objectContaining({ path: "/src/a.txt" })
      );
      expect(cacheOpens(dispatch)).toEqual([]);
    });

    it("a stale flag on another path does not block this cache hit", async () => {
      const { storeApi } = makeStoreApi({
        pathname: fileUrl(),
        files: { [hashId]: { "/src/a.txt": loadedEntry() } },
        staleFiles: { [hashId]: { "/src/other.txt": true } },
      });

      await runLocationChange(storeApi);

      expect(filesTreeLoadFile).not.toHaveBeenCalled();
    });

    // A synchronous navigation chain runs the guard before an aborted
    // reload's stale re-flag lands; the in-flight tracker must force a miss.
    it("does not serve the cache while a reload for the path is in flight", async () => {
      const { storeApi, dispatch, state } = makeStoreApi({
        pathname: fileUrl(),
        staleFiles: { [hashId]: { "/src/a.txt": true } },
        files: { [hashId]: { "/src/a.txt": loadedEntry() } },
      });
      // The FIRST reload never settles, keeping its path in flight; the
      // guard-forced second reload resolves so the test can complete.
      let loadDispatches = 0;
      dispatch.mockImplementation((a: { type?: string }) => {
        const hang =
          a?.type === "filesTree/loadFile/mock" && ++loadDispatches === 1;
        const p = hang ? new Promise(() => {}) : Promise.resolve({});
        return Object.assign(p, {
          unwrap: () => Promise.resolve({ file: { isBinary: false } }),
          abort: vi.fn(),
        });
      });
      const next = vi.fn((a) => a);
      const run = filesTreeMiddleware(storeApi)(next);

      // First navigation: stale -> reload dispatched (hangs). Simulate the
      // pending reducer clearing the flag while the read is in flight.
      void run({ type: LOCATION_CHANGE, payload: {} });
      state.filesTree.staleFiles = {};

      // Second, synchronous navigation to the same path: aborts the reload,
      // whose re-flag has not landed yet. Must reload, not serve the cache.
      await run({ type: LOCATION_CHANGE, payload: {} });

      expect(filesTreeLoadFile).toHaveBeenCalledTimes(2);
      expect(cacheOpens(dispatch)).toEqual([]);
    });

    // Watcher reloads bypass inFlightContentPaths; isReloading is the
    // guard's only signal.
    it("does not serve the cache for an entry flagged isReloading (watcher reload)", async () => {
      const { storeApi, dispatch } = makeStoreApi({
        pathname: fileUrl(),
        files: {
          [hashId]: {
            "/src/a.txt": loadedEntry({ isReloading: true }),
          },
        },
      });

      await runLocationChange(storeApi);

      expect(filesTreeLoadFile).toHaveBeenCalledWith(
        expect.objectContaining({ path: "/src/a.txt" })
      );
      expect(cacheOpens(dispatch)).toEqual([]);
    });
  });

  describe("conflict file", () => {
    const conflictUrl = () => buildConflictsUrl(repoId, filePath);
    const conflictStatus = () => {
      repository.statusFiles = [{ path: filePath, flagConflict: true }];
    };

    const allCached = () => ({
      [hashId]: {
        "/src/a.txt": loadedEntry(),
        "/src/a.txt~theirs": loadedEntry(),
        "/src/a.txt~base": loadedEntry(),
        "/src/a.txt~mine": loadedEntry(),
      },
    });

    it("switch-back with everything cached issues zero loads", async () => {
      conflictStatus();
      const { storeApi, dispatch } = makeStoreApi({
        pathname: conflictUrl(),
        files: allCached(),
      });

      await runLocationChange(storeApi);

      expect(filesTreeLoadFile).not.toHaveBeenCalled();
      expect(filesTreeLoadFileMetadata).not.toHaveBeenCalled();
      expect(cacheOpens(dispatch)).toEqual([
        "/src/a.txt",
        "/src/a.txt~theirs",
        "/src/a.txt~base",
        "/src/a.txt~mine",
      ]);
      // Resolution backup still runs — it has its own early-return guard.
      expect(initConflictFile).toHaveBeenCalledWith({
        repositoryId: repoId,
        filePath,
      });
    });

    it("re-requests only the metadata for a cached variant missing it", async () => {
      conflictStatus();
      const files = allCached();
      files[hashId]["/src/a.txt~mine"] = loadedEntry({ metadata: null });
      const { storeApi } = makeStoreApi({
        pathname: conflictUrl(),
        files,
      });

      await runLocationChange(storeApi);

      expect(filesTreeLoadFile).not.toHaveBeenCalled();
      expect(filesTreeLoadFileMetadata).toHaveBeenCalledWith(
        expect.objectContaining({
          path: "/src/a.txt~mine",
          filePath: "/src/a.txt",
          // ~mine pins to the local revision (see the fulfilled handler).
          revision: hashId,
        })
      );
    });

    it("skips ~base metadata even when missing (never fetched by design)", async () => {
      conflictStatus();
      const files = allCached();
      files[hashId]["/src/a.txt~base"] = loadedEntry({ metadata: null });
      const { storeApi } = makeStoreApi({
        pathname: conflictUrl(),
        files,
      });

      await runLocationChange(storeApi);

      expect(filesTreeLoadFileMetadata).not.toHaveBeenCalled();
    });

    it("reloads only the main file when the app's write staled it", async () => {
      conflictStatus();
      const { storeApi } = makeStoreApi({
        pathname: conflictUrl(),
        files: allCached(),
        staleFiles: { [hashId]: { "/src/a.txt": true } },
      });

      await runLocationChange(storeApi);

      const loadedPaths = vi
        .mocked(filesTreeLoadFile)
        .mock.calls.map(([arg]) => (arg as { path: string }).path);
      expect(loadedPaths).toEqual(["/src/a.txt"]);
    });

    it("reloads a variant the watcher flagged, keeping the rest cached", async () => {
      conflictStatus();
      const { storeApi } = makeStoreApi({
        pathname: conflictUrl(),
        files: allCached(),
        staleFiles: { [hashId]: { "/src/a.txt~mine": true } },
      });

      await runLocationChange(storeApi);

      const loadedPaths = vi
        .mocked(filesTreeLoadFile)
        .mock.calls.map(([arg]) => (arg as { path: string }).path);
      expect(loadedPaths).toEqual(["/src/a.txt~mine"]);
    });

    it("loads only the variants that are not cached", async () => {
      conflictStatus();
      const files = allCached();
      delete files[hashId]["/src/a.txt~theirs"];
      const { storeApi } = makeStoreApi({
        pathname: conflictUrl(),
        files,
      });

      await runLocationChange(storeApi);

      const loadedPaths = vi
        .mocked(filesTreeLoadFile)
        .mock.calls.map(([arg]) => (arg as { path: string }).path);
      expect(loadedPaths).toEqual(["/src/a.txt~theirs"]);
    });

    it("binary conflict from cache: only ~theirs is consulted, zero loads", async () => {
      conflictStatus();
      const { storeApi, dispatch } = makeStoreApi({
        pathname: conflictUrl(),
        files: {
          [hashId]: {
            "/src/a.txt": loadedEntry({
              file: {
                content: new ArrayBuffer(0),
                byteLength: 0,
                isBinary: true,
              },
            }),
            "/src/a.txt~theirs": loadedEntry(),
          },
        },
      });

      await runLocationChange(storeApi);

      expect(filesTreeLoadFile).not.toHaveBeenCalled();
      expect(cacheOpens(dispatch)).toEqual(["/src/a.txt", "/src/a.txt~theirs"]);
      // Binary conflicts resolve from revisions at commit; no text backup.
      expect(initConflictFile).not.toHaveBeenCalled();
    });

    it("loads everything on a first visit (nothing cached)", async () => {
      conflictStatus();
      const { storeApi } = makeStoreApi({ pathname: conflictUrl() });

      await runLocationChange(storeApi);

      const loadedPaths = vi
        .mocked(filesTreeLoadFile)
        .mock.calls.map(([arg]) => (arg as { path: string }).path);
      expect(loadedPaths).toEqual([
        "/src/a.txt",
        "/src/a.txt~theirs",
        "/src/a.txt~base",
        "/src/a.txt~mine",
      ]);
    });
  });

  describe("revision advance pruning", () => {
    it("updateRevisionLocal drops buckets of other revisions", async () => {
      vi.mocked(lastLoadedRepositorySelector).mockReturnValue(
        null as unknown as ReturnType<typeof lastLoadedRepositorySelector>
      );
      const { storeApi, dispatch } = makeStoreApi({
        pathname: null,
        files: { "hash-old": { "/src/a.txt": loadedEntry() } },
        list: { "hash-old": [] },
      });
      const next = vi.fn((a) => a);

      await filesTreeMiddleware(storeApi)(next)({
        type: "repositoriesSlice/updateRevisionLocal",
        payload: { revision: "hash-2" },
      });

      expect(dispatch).toHaveBeenCalledWith(
        pruneFilesTree({ keepHashId: "hash-2" })
      );
    });

    it("does not prune when only the current revision is cached", async () => {
      vi.mocked(lastLoadedRepositorySelector).mockReturnValue(
        null as unknown as ReturnType<typeof lastLoadedRepositorySelector>
      );
      const { storeApi, dispatch } = makeStoreApi({
        pathname: null,
        files: { "hash-2": { "/src/a.txt": loadedEntry() } },
        list: { "hash-2": [] },
      });
      const next = vi.fn((a) => a);

      await filesTreeMiddleware(storeApi)(next)({
        type: "repositoriesSlice/updateRevisionLocal",
        payload: { revision: "hash-2" },
      });

      expect(dispatchedTypes(dispatch)).not.toContain(pruneFilesTree.type);
    });

    it("loreLoadRepository.fulfilled prunes buckets from before the commit/sync", async () => {
      const { storeApi, dispatch } = makeStoreApi({
        pathname: null,
        files: {
          "hash-old": { "/src/a.txt": loadedEntry() },
          [hashId]: { "/src/b.txt": loadedEntry() },
        },
        list: {},
      });
      const next = vi.fn((a) => a);

      await filesTreeMiddleware(storeApi)(next)({
        type: "lore/loadRepository/fulfilled",
        payload: {},
      });

      expect(dispatch).toHaveBeenCalledWith(
        pruneFilesTree({ keepHashId: hashId })
      );
    });
  });

  describe("refresh after a sync", () => {
    const syncFulfilled = { type: "lore/revisionSync/fulfilled", payload: {} };
    const replaceCalls = (dispatch: ReturnType<typeof vi.fn>) =>
      dispatch.mock.calls.filter(
        ([a]) => (a as { type?: string })?.type === replace("/").type
      );

    it("stales every cached file and re-runs the file browser navigation", async () => {
      const url = buildFileBrowserUrl(repoId, branchName, "src/a.txt");
      const { storeApi, dispatch } = makeStoreApi({
        pathname: url,
        files: {
          [hashId]: {
            "/src/a.txt": loadedEntry(),
            "/README.md": loadedEntry(),
          },
        },
      });

      await filesTreeMiddleware(storeApi)(vi.fn((a) => a))(syncFulfilled);

      expect(dispatch).toHaveBeenCalledWith(
        invalidateFiles({ hashId, paths: ["/src/a.txt", "/README.md"] })
      );
      expect(replaceCalls(dispatch)).toEqual([[replace(url)]]);
    });

    it("stales the cache but does not navigate outside the file browser", async () => {
      const { storeApi, dispatch } = makeStoreApi({
        pathname: buildConflictsUrl(repoId, "src/a.txt"),
        files: { [hashId]: { "/src/a.txt": loadedEntry() } },
      });

      await filesTreeMiddleware(storeApi)(vi.fn((a) => a))(syncFulfilled);

      expect(dispatch).toHaveBeenCalledWith(
        invalidateFiles({ hashId, paths: ["/src/a.txt"] })
      );
      expect(replaceCalls(dispatch)).toEqual([]);
    });
  });
});
