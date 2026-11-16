// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Its Promise.allSettled dropped every rejection, so a just-committed revision
// could never appear with nothing said. The refetches are marked background so a
// persistent failure reaches the stale-data warning.
//
// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from "vitest";

import { loreRevisionCommit } from "../../actions/loreRevisionCommit";
import { loreRevisionHistory } from "../../actions/loreRevisionHistory";
import { lastLoadedRepositorySelector } from "../../selectors/lastLoadedRepositorySelector";
import { refreshRevisionsMiddleware } from "../refreshRevisionsMiddleware";

import type { SliceRepository } from "../../slices/repositoriesSlice";
import type { AppDispatch, RootState } from "../../store";
import type { MiddlewareAPI } from "@reduxjs/toolkit";

vi.mock("../../actions/loreRevisionHistory", () => {
  // The middleware calls loreRevisionHistory.rejected.match(), so the mock
  // must carry it. Never matches: this test drives the uncancelled path.
  const mock = vi.fn((arg) => ({
    type: "lore/revisionHistory/mock",
    arg,
  }));
  (mock as unknown as { rejected: { match: () => boolean } }).rejected = {
    match: () => false,
  };
  return { loreRevisionHistory: mock };
});

vi.mock("../../selectors/lastLoadedRepositorySelector", () => ({
  lastLoadedRepositorySelector: vi.fn(),
}));

const remoteRepo = {
  id: "repo-1",
  repositoryPath: "/repo",
  isLocalOnly: false,
} as unknown as SliceRepository;

const setup = () => {
  const dispatch = vi.fn();
  const storeApi = {
    dispatch,
    getState: () =>
      ({
        branches: { selectedBranchId: "branch-a" },
      }) as unknown as RootState,
  } as unknown as MiddlewareAPI<AppDispatch, RootState>;
  return {
    dispatch,
    invoke: refreshRevisionsMiddleware(storeApi)(vi.fn()),
  };
};

const commitFulfilled = {
  type: loreRevisionCommit.fulfilled.type,
  meta: {
    requestId: "req",
    arg: { repositoryId: "repo-1", repositoryPath: "/repo" },
  },
  payload: undefined,
};

beforeEach(() => {
  vi.mocked(lastLoadedRepositorySelector).mockReturnValue(remoteRepo);
  vi.mocked(loreRevisionHistory).mockClear();
});

describe("refreshRevisionsMiddleware", () => {
  it("marks its post-commit refetches as background so failures are not lost", async () => {
    const { invoke } = setup();

    await invoke(commitFulfilled);

    expect(vi.mocked(loreRevisionHistory).mock.calls.length).toBeGreaterThan(0);
    for (const [arg] of vi.mocked(loreRevisionHistory).mock.calls) {
      expect(arg).toMatchObject({ background: true });
    }
  });
});
