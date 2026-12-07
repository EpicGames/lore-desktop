// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from "vitest";

import { loreBranchInfoLookup } from "../../actions/loreBranchInfoLookup";
import { loreLoadRepository } from "../../actions/loreLoadRepository";
import { setMergingFromBranchName } from "../../slices/branchesSlice";
import { conflictBranchTrackingMiddleware } from "../conflictBranchTrackingMiddleware";

import type * as LookupModule from "../../actions/loreBranchInfoLookup";
import type { SliceRepository } from "../../slices/repositoriesSlice";
import type { AppDispatch, RootState } from "../../store";
import type { MiddlewareAPI } from "@reduxjs/toolkit";

vi.mock("../../actions/loreBranchInfoLookup", async (importOriginal) => {
  const actual = await importOriginal<typeof LookupModule>();
  return {
    loreBranchInfoLookup: Object.assign(
      vi.fn((arg) => ({ type: "lore/branchInfoLookup/mock", arg })),
      { fulfilled: actual.loreBranchInfoLookup.fulfilled }
    ),
  };
});

const loaded = vi.hoisted(() => ({ repo: null as unknown }));
vi.mock("../../selectors/lastLoadedRepositorySelector", () => ({
  lastLoadedRepositorySelector: () => loaded.repo,
}));

const MERGED = "a".repeat(64);
const repo = {
  id: "r1",
  repositoryPath: "/repo",
  statusFiles: [{ flagConflict: 1 }],
  statusRevision: {
    revisionMerged: MERGED,
    revisionMergedParentBranch: "b-src",
  },
} as unknown as SliceRepository;

function setup(branches: Record<string, unknown> = {}) {
  const state = {
    branches: {
      list: { r1: { local: {}, remote: {} } },
      mergingFromBranchName: null,
      ...branches,
    },
  } as unknown as RootState;
  const dispatch = vi.fn((action: { type: string }) =>
    action.type === "lore/branchInfoLookup/mock"
      ? Promise.resolve(
          loreBranchInfoLookup.fulfilled(
            { id: "b-src", name: "feature/src", latest: "r" } as never,
            "req",
            { repositoryId: "r1", path: "/repo", branch: "b-src" }
          )
        )
      : action
  );
  const storeApi = {
    getState: () => state,
    dispatch,
  } as unknown as MiddlewareAPI<AppDispatch, RootState>;
  const run = () =>
    conflictBranchTrackingMiddleware(storeApi)(vi.fn())(
      loreLoadRepository.fulfilled(repo, "req", { path: "/repo" })
    );
  return { dispatch, run };
}

describe("conflictBranchTrackingMiddleware lookup", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    loaded.repo = repo;
  });

  it("conflict tracking resolves a remote-only merge source via branchInfo", async () => {
    const { dispatch, run } = setup();

    run();
    await Promise.resolve();
    await Promise.resolve();

    expect(loreBranchInfoLookup).toHaveBeenCalledWith({
      repositoryId: "r1",
      path: "/repo",
      branch: "b-src",
    });
    expect(dispatch).toHaveBeenCalledWith(
      setMergingFromBranchName("feature/src")
    );
  });

  it("ignores a late result after the repo switched", async () => {
    const { dispatch, run } = setup();
    loaded.repo = { ...repo, id: "r2" };

    run();
    await Promise.resolve();
    await Promise.resolve();

    expect(dispatch).not.toHaveBeenCalledWith(
      setMergingFromBranchName("feature/src")
    );
  });

  it("looks the source up when the repo has no branch list yet", async () => {
    const { run } = setup({ list: {} });

    run();

    expect(loreBranchInfoLookup).toHaveBeenCalledOnce();
  });

  it("does not look up a branch the listings hold", () => {
    const { run } = setup({
      list: {
        r1: {
          local: { "b-src": { id: "b-src", name: "feature/src", latest: "x" } },
          remote: {},
        },
      },
    });

    run();

    expect(loreBranchInfoLookup).not.toHaveBeenCalled();
  });

  it("lookup runs once per id", () => {
    const { run } = setup({
      lookedUp: { r1: Object.assign(Object.create(null), { "b-src": null }) },
    });

    run();

    expect(loreBranchInfoLookup).not.toHaveBeenCalled();
  });

  it("uses an earlier lookup without asking again", () => {
    const { dispatch, run } = setup({
      lookedUp: {
        r1: Object.assign(Object.create(null), {
          "b-src": { id: "b-src", name: "feature/src", latest: "r" },
        }),
      },
    });

    run();

    expect(loreBranchInfoLookup).not.toHaveBeenCalled();
    expect(dispatch).toHaveBeenCalledWith(
      setMergingFromBranchName("feature/src")
    );
  });
});
