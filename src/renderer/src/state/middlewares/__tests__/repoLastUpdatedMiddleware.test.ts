// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// The cell holds a skeleton until a value is dispatched, so every path must end
// in a resolve thunk or a null dispatch — and skip a head that hasn't moved.
//
// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from "vitest";

import { hydrateState } from "../../actions/hydrateState";
import { loreLoadRepository } from "../../actions/loreLoadRepository";
import { loreResolveRepoLastUpdated } from "../../actions/loreResolveRepoLastUpdated";
import {
  getRepositoryEntryKey,
  setRepoLastUpdated,
} from "../../slices/repositoriesSlice";
import { repoLastUpdatedMiddleware } from "../repoLastUpdatedMiddleware";

import type {
  RepoLastUpdatedEntry,
  SliceRepository,
} from "../../slices/repositoriesSlice";
import type { AppDispatch, RootState } from "../../store";
import type { MiddlewareAPI } from "@reduxjs/toolkit";

vi.mock("../../actions/loreResolveRepoLastUpdated", () => ({
  loreResolveRepoLastUpdated: vi.fn((arg) => ({
    type: "lore/resolveRepoLastUpdated/mock",
    arg,
  })),
}));

const ZERO_HASH =
  "0000000000000000000000000000000000000000000000000000000000000000";

const HEAD = "aaaa";

function makeRepo(overrides: Partial<SliceRepository> = {}): SliceRepository {
  return {
    id: "repo-1",
    repositoryPath: "/repo",
    statusRevision: { revision: HEAD, revisionLocal: HEAD },
    ...overrides,
  } as unknown as SliceRepository;
}

const repoKey = getRepositoryEntryKey(makeRepo());

function makeStoreApi(
  repos: SliceRepository[] = [],
  repoLastUpdated: Record<string, RepoLastUpdatedEntry | undefined> = {}
) {
  const list: Record<string, SliceRepository> = {};
  for (const repo of repos) list[getRepositoryEntryKey(repo)] = repo;

  const dispatch = vi.fn();
  const storeApi = {
    getState: vi.fn(
      () =>
        ({ repositories: { list, repoLastUpdated } }) as unknown as RootState
    ),
    dispatch,
  } as unknown as MiddlewareAPI<AppDispatch, RootState>;
  return { storeApi, dispatch };
}

function loadRepositoryFulfilled(repo: SliceRepository, reqId: string) {
  return loreLoadRepository.fulfilled(repo, reqId, {
    path: repo.repositoryPath,
    statusArgs: { staged: true, checkDirty: true },
  });
}

describe("repoLastUpdatedMiddleware", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("resolves the local revision when it is set", () => {
    const repo = makeRepo({
      statusRevision: {
        revision: "remote-head",
        revisionLocal: HEAD,
      },
    } as Partial<SliceRepository>);
    const { storeApi } = makeStoreApi();

    repoLastUpdatedMiddleware(storeApi)(vi.fn())(
      loadRepositoryFulfilled(repo, "req-1")
    );

    expect(loreResolveRepoLastUpdated).toHaveBeenCalledWith({
      entryKey: repoKey,
      repositoryPath: "/repo",
      revision: HEAD,
    });
  });

  it("falls back to the current revision when revisionLocal is zeroed", () => {
    const repo = makeRepo({
      statusRevision: {
        revision: HEAD,
        revisionLocal: ZERO_HASH,
      },
    } as Partial<SliceRepository>);
    const { storeApi } = makeStoreApi();

    repoLastUpdatedMiddleware(storeApi)(vi.fn())(
      loadRepositoryFulfilled(repo, "req-2")
    );

    expect(loreResolveRepoLastUpdated).toHaveBeenCalledWith({
      entryKey: repoKey,
      repositoryPath: "/repo",
      revision: HEAD,
    });
  });

  it("dispatches a null timestamp for a repo with no commits instead of leaving the skeleton", () => {
    const repo = makeRepo({
      statusRevision: {
        revision: ZERO_HASH,
        revisionLocal: ZERO_HASH,
      },
    } as Partial<SliceRepository>);
    const { storeApi, dispatch } = makeStoreApi();

    repoLastUpdatedMiddleware(storeApi)(vi.fn())(
      loadRepositoryFulfilled(repo, "req-3")
    );

    expect(loreResolveRepoLastUpdated).not.toHaveBeenCalled();
    expect(dispatch).toHaveBeenCalledWith(
      setRepoLastUpdated({ entryKey: repoKey, timestamp: null, revision: "" })
    );
  });

  it("skips a repo whose head has not moved since it was resolved", () => {
    const { storeApi, dispatch } = makeStoreApi([], {
      [repoKey]: { timestamp: 1_700_000_000_000, revision: HEAD },
    });

    repoLastUpdatedMiddleware(storeApi)(vi.fn())(
      loadRepositoryFulfilled(makeRepo(), "req-4")
    );

    expect(loreResolveRepoLastUpdated).not.toHaveBeenCalled();
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("skips a headless repo already resolved to null", () => {
    const repo = makeRepo({
      statusRevision: { revision: ZERO_HASH, revisionLocal: ZERO_HASH },
    } as Partial<SliceRepository>);
    const { storeApi, dispatch } = makeStoreApi([], {
      [repoKey]: { timestamp: null, revision: "" },
    });

    repoLastUpdatedMiddleware(storeApi)(vi.fn())(
      loadRepositoryFulfilled(repo, "req-5")
    );

    expect(dispatch).not.toHaveBeenCalled();
  });

  it("re-resolves once the head moves", () => {
    const { storeApi } = makeStoreApi([], {
      [repoKey]: { timestamp: 1_700_000_000_000, revision: "older-head" },
    });

    repoLastUpdatedMiddleware(storeApi)(vi.fn())(
      loadRepositoryFulfilled(makeRepo(), "req-6")
    );

    expect(loreResolveRepoLastUpdated).toHaveBeenCalledWith({
      entryKey: repoKey,
      repositoryPath: "/repo",
      revision: HEAD,
    });
  });

  it("ignores a repo with no local path", () => {
    const repo = makeRepo({ repositoryPath: "" });
    const { storeApi, dispatch } = makeStoreApi();

    repoLastUpdatedMiddleware(storeApi)(vi.fn())(
      loadRepositoryFulfilled(repo, "req-7")
    );

    expect(loreResolveRepoLastUpdated).not.toHaveBeenCalled();
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("resolves every persisted repo on hydrate", () => {
    const repoTwo = makeRepo({
      id: "repo-2",
      repositoryPath: "/other-repo",
      statusRevision: { revision: "bbbb", revisionLocal: "bbbb" },
    } as Partial<SliceRepository>);
    const { storeApi } = makeStoreApi([makeRepo(), repoTwo]);

    repoLastUpdatedMiddleware(storeApi)(vi.fn())(hydrateState({}));

    expect(loreResolveRepoLastUpdated).toHaveBeenCalledTimes(2);
    expect(loreResolveRepoLastUpdated).toHaveBeenCalledWith({
      entryKey: getRepositoryEntryKey(repoTwo),
      repositoryPath: "/other-repo",
      revision: "bbbb",
    });
  });

  it("does not re-resolve persisted repos whose timestamp was restored", () => {
    const { storeApi, dispatch } = makeStoreApi([makeRepo()], {
      [repoKey]: { timestamp: 1_700_000_000_000, revision: HEAD },
    });

    repoLastUpdatedMiddleware(storeApi)(vi.fn())(hydrateState({}));

    expect(loreResolveRepoLastUpdated).not.toHaveBeenCalled();
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("passes unrelated actions through untouched", () => {
    const { storeApi, dispatch } = makeStoreApi();
    const next = vi.fn();
    const action = { type: "some/other/action" };

    repoLastUpdatedMiddleware(storeApi)(next)(action);

    expect(next).toHaveBeenCalledWith(action);
    expect(dispatch).not.toHaveBeenCalled();
  });
});
