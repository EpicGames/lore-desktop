// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from "vitest";

import { loreLoadRepository } from "../../actions/loreLoadRepository";
import { observabilityContextMiddleware } from "../observabilityContextMiddleware";

import type { SliceRepository } from "../../slices/repositoriesSlice";
import type { AppDispatch, RootState } from "../../store";
import type { MiddlewareAPI, UnknownAction } from "@reduxjs/toolkit";

const REPO_HASH = "hash-1";
const REPO_ID = "repo-id-1";

interface Fixture {
  fileCount?: number;
  revisionNumber?: number;
  localBranches?: string[];
  remoteBranches?: string[];
  hasCompletedBranchList?: boolean;
  isListingBranches?: boolean;
}

function branchRecord(ids: string[]) {
  return Object.fromEntries(
    ids.map((id) => [id, { id, name: `name-${id}`, category: "" }])
  );
}

function makeState(fixture: Fixture): RootState {
  return {
    repositories: {
      lastLoadedRepositoryHash: REPO_HASH,
      list: {
        [REPO_HASH]: {
          id: REPO_ID,
          repositoryPath: "/secret/path",
          repositoryName: "secret-name",
          fileCount: fixture.fileCount,
          statusRevision: {
            branch: "branch-id",
            branchName: "main",
            revision: "rev-hash",
            revisionNumber: fixture.revisionNumber,
          },
        },
      },
    },
    branches: {
      selectedBranchId: null,
      list: {
        [REPO_ID]: {
          local: branchRecord(fixture.localBranches ?? []),
          remote: branchRecord(fixture.remoteBranches ?? []),
          isListingBranches: fixture.isListingBranches ?? false,
          hasCompletedBranchList: fixture.hasCompletedBranchList ?? true,
        },
      },
    },
  } as unknown as RootState;
}

function loadFulfilled(): UnknownAction {
  return loreLoadRepository.fulfilled(
    { id: REPO_ID } as unknown as SliceRepository,
    "req-1",
    { path: "/secret/path" }
  ) as unknown as UnknownAction;
}

describe("observabilityContextMiddleware", () => {
  let state: RootState;
  let record: ReturnType<typeof vi.fn>;
  let dispatch: (action: UnknownAction) => void;

  beforeEach(() => {
    record = vi.fn();
    window.api = {
      recordObservability: record,
    } as unknown as typeof window.api;
    state = makeState({
      fileCount: 1200,
      revisionNumber: 42,
      localBranches: ["a", "b"],
      remoteBranches: ["b", "c"],
    });
    const storeApi = {
      getState: () => state,
      dispatch: vi.fn(),
    } as unknown as MiddlewareAPI<AppDispatch, RootState>;
    const next = vi.fn();
    const handler = observabilityContextMiddleware(storeApi)(next);
    dispatch = (action) => handler(action);
  });

  it("sends nothing before a repository has loaded", () => {
    dispatch({ type: "some/other" });

    expect(record).not.toHaveBeenCalled();
  });

  it("sends the repository context after a load", () => {
    dispatch(loadFulfilled());

    expect(record).toHaveBeenCalledTimes(1);
    expect(record).toHaveBeenCalledWith({
      kind: "repositoryContext",
      fileCount: 1200,
      headRevision: 42,
      // Local and remote are merged by id, as the plugin branch count is.
      branchCount: 3,
    });
  });

  it("counts remote branches even when the branch filter hides them", () => {
    state = {
      ...state,
      global: { branchFilter: { local: true, remote: false, archived: false } },
    } as unknown as RootState;

    dispatch(loadFulfilled());

    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({ branchCount: 3 })
    );
  });

  it("does not resend unchanged values", () => {
    dispatch(loadFulfilled());
    dispatch({ type: "some/other" });
    dispatch(loadFulfilled());

    expect(record).toHaveBeenCalledTimes(1);
  });

  it("sends again when the branch count changes", () => {
    dispatch(loadFulfilled());
    state = makeState({
      fileCount: 1200,
      revisionNumber: 42,
      localBranches: ["a", "b", "d"],
      remoteBranches: ["b", "c"],
    });
    dispatch({ type: "branches/updated" });

    expect(record).toHaveBeenCalledTimes(2);
    expect(record).toHaveBeenLastCalledWith({
      kind: "repositoryContext",
      fileCount: 1200,
      headRevision: 42,
      branchCount: 4,
    });
  });

  it("sends again when the head revision changes", () => {
    dispatch(loadFulfilled());
    state = makeState({
      fileCount: 1200,
      revisionNumber: 43,
      localBranches: ["a", "b"],
      remoteBranches: ["b", "c"],
    });
    dispatch(loadFulfilled());

    expect(record).toHaveBeenCalledTimes(2);
    expect(record.mock.calls[1][0]).toMatchObject({ headRevision: 43 });
  });

  it("omits unknown values and skips the count of a list still streaming", () => {
    state = makeState({
      revisionNumber: 7,
      localBranches: ["a"],
      isListingBranches: true,
    });
    dispatch(loadFulfilled());

    expect(record).toHaveBeenCalledWith({
      kind: "repositoryContext",
      headRevision: 7,
    });
  });

  it("sends no strings other than kind", () => {
    dispatch(loadFulfilled());

    const payload = record.mock.calls[0][0] as Record<string, unknown>;
    for (const [key, value] of Object.entries(payload)) {
      if (key === "kind") continue;
      expect(typeof value).toBe("number");
    }
  });

  it("sends nothing when recordObservability is missing", () => {
    window.api = {} as unknown as typeof window.api;

    expect(() => dispatch(loadFulfilled())).not.toThrow();
    expect(record).not.toHaveBeenCalled();
  });

  it("swallows a throwing recordObservability", () => {
    record.mockImplementation(() => {
      throw new Error("preload broke");
    });

    expect(() => dispatch(loadFulfilled())).not.toThrow();
  });
});
