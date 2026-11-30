// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Tests for the repo-metadata watcher refresh.
//
// A change under the .lore/.urc metadata dir (e.g. a CLI commit on the same
// repo) reloads repository status and the current branch's revision list. The
// refresh is suppressed while an in-app commit or branch switch is in flight,
// since those drive their own refresh and write to .lore as they run.
//
// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from "vitest";

import { loreFileStage } from "../../actions/loreFileStage";
import { loreLoadRepository } from "../../actions/loreLoadRepository";
import { loreMarkDirty } from "../../actions/loreMarkDirty";
import { loreRevisionHistory } from "../../actions/loreRevisionHistory";
import { lastLoadedRepositorySelector } from "../../selectors/lastLoadedRepositorySelector";
import {
  markBranchRevisionsStale,
  pruneStaleBranchRevisions,
} from "../../slices/revisionsSlice";
import { repositoryMetaMiddleware } from "../repositoryMetaMiddleware";

import type { AppDispatch, RootState } from "../../store";
import type { MiddlewareAPI } from "@reduxjs/toolkit";

vi.mock("../../actions/loreLoadRepository", () => {
  // The middleware inspects the fulfilled action's args, so the mock needs it.
  const fulfilled = (_payload: unknown, requestId: string, arg: unknown) => ({
    type: "lore/loadRepository/fulfilled",
    meta: { requestId, arg },
  });
  fulfilled.match = (a: { type?: string }) =>
    a?.type === "lore/loadRepository/fulfilled";
  return {
    loreLoadRepository: Object.assign(
      vi.fn((arg) => ({ type: "lore/loadRepository/mock", arg })),
      { fulfilled }
    ),
  };
});

vi.mock("../../actions/loreRevisionHistory", () => {
  // anyRevisionFetchUnconfirmed inspects each settled fetch with
  // loreRevisionHistory.rejected.match, so the mock must carry it.
  const rejected = {
    match: (a: { type?: string }) =>
      a?.type === "lore/revisionHistory/rejected",
  };
  return {
    loreRevisionHistory: Object.assign(
      vi.fn((arg) => ({ type: "lore/revisionHistory/mock", arg })),
      { rejected }
    ),
  };
});

vi.mock("../../slices/revisionsSlice", () => ({
  markBranchRevisionsStale: vi.fn((arg) => ({
    type: "revisions/markStale",
    arg,
  })),
  pruneStaleBranchRevisions: vi.fn((arg) => ({ type: "revisions/prune", arg })),
}));

vi.mock("../../selectors/lastLoadedRepositorySelector", () => ({
  lastLoadedRepositorySelector: vi.fn(),
}));

function makeStoreApi(
  overrides: {
    isSwitchingBranch?: boolean;
    isCommitting?: boolean;
    selectedBranchId?: string | null;
    dispatchImpl?: (action: unknown) => unknown;
  } = {}
) {
  const {
    isSwitchingBranch = false,
    isCommitting = false,
    selectedBranchId = "branch-1",
    dispatchImpl = () => Promise.resolve(),
  } = overrides;
  const dispatch = vi.fn(dispatchImpl);
  const storeApi = {
    getState: vi.fn(
      () =>
        ({
          branches: { isSwitchingBranch, selectedBranchId },
          revisions: { isCommitting },
        }) as unknown as RootState
    ),
    dispatch,
  } as unknown as MiddlewareAPI<AppDispatch, RootState>;
  return { storeApi, dispatch };
}

type MetaCallback = () => Promise<void> | void;

function install(storeApi: MiddlewareAPI<AppDispatch, RootState>) {
  let captured: MetaCallback | undefined;
  (window as unknown as { api: { onRepositoryMetaChange: unknown } }).api = {
    onRepositoryMetaChange: (cb: MetaCallback) => {
      captured = cb;
    },
  };
  const next = vi.fn((a) => a);
  const invoke = repositoryMetaMiddleware(storeApi)(next);
  return { metaCallback: () => captured!, invoke };
}

const setLocalOnly = () =>
  vi.mocked(lastLoadedRepositorySelector).mockReturnValue({
    id: "repo-1",
    repositoryPath: "/repo",
    isLocalOnly: true,
  } as unknown as ReturnType<typeof lastLoadedRepositorySelector>);

describe("repositoryMetaMiddleware", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(lastLoadedRepositorySelector).mockReturnValue({
      id: "repo-1",
      repositoryPath: "/repo",
      isLocalOnly: false,
    } as unknown as ReturnType<typeof lastLoadedRepositorySelector>);
  });

  it("reloads status and revisions on a metadata change", async () => {
    const { storeApi } = makeStoreApi();
    const { metaCallback } = install(storeApi);

    await metaCallback()();

    expect(loreLoadRepository).toHaveBeenCalledWith({
      path: "/repo",
      background: true,
      statusArgs: { staged: true, checkDirty: true },
    });
    expect(loreRevisionHistory).toHaveBeenCalledTimes(1);
    expect(loreRevisionHistory).toHaveBeenCalledWith(
      expect.objectContaining({ globalArgs: { local: true, remote: false } })
    );
  });

  // The local read starts at the local tip, so newer server rows would be
  // pruned as unconfirmed.
  it("keeps server revisions: adds local rows without pruning", async () => {
    const { storeApi } = makeStoreApi();
    const { metaCallback } = install(storeApi);

    await metaCallback()();

    expect(markBranchRevisionsStale).not.toHaveBeenCalled();
    expect(pruneStaleBranchRevisions).not.toHaveBeenCalled();
  });

  it("prunes rows the local read no longer confirms on a local-only repo", async () => {
    setLocalOnly();
    const { storeApi } = makeStoreApi();
    const { metaCallback } = install(storeApi);

    await metaCallback()();

    expect(markBranchRevisionsStale).toHaveBeenCalledWith({
      repositoryId: "repo-1",
      branchId: "branch-1",
    });
    expect(pruneStaleBranchRevisions).toHaveBeenCalledWith({
      repositoryId: "repo-1",
      branchId: "branch-1",
    });
  });

  // A branch switch cancels this repo's in-flight revision reads. Pruning then
  // would delete every revision the cancelled stream had not yet re-confirmed,
  // and a mid-stream cancel leaves a non-empty partial set, so the slice's
  // empty-set bail does not catch it.
  it("does not prune when a revision fetch was cancelled", async () => {
    setLocalOnly();
    const { storeApi } = makeStoreApi({
      dispatchImpl: (action) =>
        (action as { type?: string })?.type === "lore/revisionHistory/mock"
          ? Promise.resolve({
              type: "lore/revisionHistory/rejected",
              error: { name: "AbortError" },
            })
          : Promise.resolve(),
    });
    const { metaCallback } = install(storeApi);

    await metaCallback()();

    expect(loreRevisionHistory).toHaveBeenCalledTimes(1);
    expect(pruneStaleBranchRevisions).not.toHaveBeenCalled();
  });

  it("never fetches remote history on a metadata change", async () => {
    const { storeApi } = makeStoreApi();
    const { metaCallback } = install(storeApi);

    await metaCallback()();

    expect(loreRevisionHistory).toHaveBeenCalledTimes(1);
    expect(loreRevisionHistory).toHaveBeenCalledWith(
      expect.objectContaining({ globalArgs: { local: true, remote: false } })
    );
  });

  it("suppresses the refresh while an in-app commit is in flight", async () => {
    const { storeApi } = makeStoreApi({ isCommitting: true });
    const { metaCallback } = install(storeApi);

    await metaCallback()();

    expect(loreLoadRepository).not.toHaveBeenCalled();
    expect(loreRevisionHistory).not.toHaveBeenCalled();
  });

  it("suppresses the refresh while a branch switch is in flight", async () => {
    const { storeApi } = makeStoreApi({ isSwitchingBranch: true });
    const { metaCallback } = install(storeApi);

    await metaCallback()();

    expect(loreLoadRepository).not.toHaveBeenCalled();
    expect(loreRevisionHistory).not.toHaveBeenCalled();
  });

  it("reloads status but skips revisions when no branch is selected", async () => {
    const { storeApi } = makeStoreApi({ selectedBranchId: null });
    const { metaCallback } = install(storeApi);

    await metaCallback()();

    expect(loreLoadRepository).toHaveBeenCalled();
    expect(loreRevisionHistory).not.toHaveBeenCalled();
  });

  // The signal is debounced, so it lands after the write settled. Only writes
  // may suppress it: a read that merely happened nearby must not, or an external
  // CLI commit right after one is dropped and the tree stays stale.
  describe("own-write suppression", () => {
    const stage = () =>
      loreFileStage.fulfilled(undefined, "req", {
        repositoryPath: "/repo",
        repositoryId: "repo-1",
        paths: ["/repo/a.txt"],
      });

    it("refreshes when only a read preceded the change", async () => {
      const { storeApi } = makeStoreApi();
      const { metaCallback, invoke } = install(storeApi);

      invoke({ type: "lore/revisionHistory/fulfilled" });
      invoke({ type: "lore/branchList/fulfilled" });
      invoke({ type: "lore/revisionInfo/fulfilled" });
      await metaCallback()();

      expect(loreLoadRepository).toHaveBeenCalledWith({
        path: "/repo",
        background: true,
        statusArgs: { staged: true, checkDirty: true },
      });
    });

    it("skips the refresh right after one of our writes", async () => {
      const { storeApi } = makeStoreApi();
      const { metaCallback, invoke } = install(storeApi);

      invoke(stage());
      vi.mocked(loreLoadRepository).mockClear();
      await metaCallback()();

      expect(loreLoadRepository).not.toHaveBeenCalled();
      expect(markBranchRevisionsStale).not.toHaveBeenCalled();
    });

    // The watcher debounce restarts on every .lore write, and a checkDirty read
    // persists dirty flags — so the signal is timed off the read, not the action.
    // Without this the window would depend on how long a read takes.
    it("skips the refresh after a completed repo-wide read", async () => {
      const { storeApi } = makeStoreApi();
      const { metaCallback, invoke } = install(storeApi);

      invoke(
        loreLoadRepository.fulfilled({} as never, "req", {
          path: "/repo",
          statusArgs: { staged: true, checkDirty: true },
        })
      );
      vi.mocked(loreLoadRepository).mockClear();
      await metaCallback()();

      expect(loreLoadRepository).not.toHaveBeenCalled();
    });

    // A scoped read refreshed only its own paths, so it cannot stand in for the
    // repo-wide signal.
    it("still refreshes after a completed scoped read", async () => {
      const { storeApi } = makeStoreApi();
      const { metaCallback, invoke } = install(storeApi);

      invoke(
        loreLoadRepository.fulfilled({} as never, "req", {
          path: "/repo",
          statusArgs: { staged: true, checkDirty: true, paths: ["a.txt"] },
        })
      );
      vi.mocked(loreLoadRepository).mockClear();
      await metaCallback()();

      expect(loreLoadRepository).toHaveBeenCalledWith({
        path: "/repo",
        background: true,
        statusArgs: { staged: true, checkDirty: true },
      });
    });

    it("skips the refresh for the whole of a mark-dirty run", async () => {
      vi.useFakeTimers();
      const { storeApi } = makeStoreApi();
      const { metaCallback, invoke } = install(storeApi);
      const arg = { repositoryPath: "/repo", paths: ["/repo/a.txt"] };

      invoke(loreMarkDirty.pending("req", arg));
      vi.advanceTimersByTime(10_000);
      await metaCallback()();
      expect(loreLoadRepository).not.toHaveBeenCalled();

      invoke(loreMarkDirty.rejected(new Error("failed"), "req", arg));
      await metaCallback()();
      expect(loreLoadRepository).not.toHaveBeenCalled();

      vi.advanceTimersByTime(2001);
      await metaCallback()();
      expect(loreLoadRepository).toHaveBeenCalledTimes(1);
      vi.useRealTimers();
    });

    it("refreshes again once the window has elapsed", async () => {
      vi.useFakeTimers();
      const { storeApi } = makeStoreApi();
      const { metaCallback, invoke } = install(storeApi);

      invoke(stage());
      vi.advanceTimersByTime(2001);
      vi.mocked(loreLoadRepository).mockClear();
      await metaCallback()();

      expect(loreLoadRepository).toHaveBeenCalledWith({
        path: "/repo",
        background: true,
        statusArgs: { staged: true, checkDirty: true },
      });
      vi.useRealTimers();
    });
  });
});
