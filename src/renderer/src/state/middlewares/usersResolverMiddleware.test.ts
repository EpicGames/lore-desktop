// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from "vitest";

import { usersResolverMiddleware } from "./usersResolverMiddleware";
import { loreLoadRepository } from "../actions/loreLoadRepository";
import { loreResolveCurrentUser } from "../actions/loreResolveCurrentUser";
import { loreRevisionHistory } from "../actions/loreRevisionHistory";
import { lastLoadedRepositoryRevisionsSelector } from "../selectors/lastLoadedRepositoryRevisionsSelector";
import { lastLoadedRepositorySelector } from "../selectors/lastLoadedRepositorySelector";
import { revisionsHistoryBranchPointUserSelector } from "../selectors/revisionsHistoryBranchPointUserSelector";
import { revisionsHistorySelectedBranchIdSelector } from "../selectors/revisionsHistorySelectedBranchIdSelector";

import type { SliceRepository } from "../slices/repositoriesSlice";
import type { AppDispatch, RootState } from "../store";
import type { MiddlewareAPI } from "@reduxjs/toolkit";

vi.mock("../selectors/lastLoadedRepositorySelector", () => ({
  lastLoadedRepositorySelector: vi.fn(),
  hasLastLoadedRepositorySelector: vi.fn(),
  lastLoadedRepositoryBranchNameSelector: vi.fn(),
  lastLoadedRepositoryBranchListSelector: vi.fn(),
  lastLoadedRepositoryLocalBranchesSelector: vi.fn(),
  lastLoadedRepositoryRemoteBranchesSelector: vi.fn(),
  lastLoadedRepositoryBranchListLoadingGateSelector: vi.fn(),
  lastLoadedRepositoryUsersSelector: vi.fn(),
  lastLoadedRepositoryDefaultBranchIdSelector: vi.fn(),
  lastLoadedRepositoryDefaultBranchNameSelector: vi.fn(),
}));

vi.mock("../selectors/lastLoadedRepositoryRevisionsSelector", () => ({
  lastLoadedRepositoryRevisionsSelector: vi.fn(() => []),
}));

vi.mock("../selectors/revisionsHistoryBranchPointUserSelector", () => ({
  revisionsHistoryBranchPointUserSelector: vi.fn(() => ({ userId: "" })),
}));

vi.mock("../selectors/revisionsHistorySelectedBranchIdSelector", () => ({
  revisionsHistorySelectedBranchIdSelector: vi.fn(() => "branch-selected"),
}));

const requestUsersMock = vi.fn((..._args: unknown[]) => Promise.resolve());
vi.mock("@renderer/utils/userInfoBatcher", () => ({
  requestUsers: (...args: unknown[]) => requestUsersMock(...args),
}));

vi.mock("../actions/loreResolveCurrentUser", () => ({
  loreResolveCurrentUser: Object.assign(
    vi.fn((arg) => ({ type: "lore/resolveCurrentUser", payload: arg })),
    { fulfilled: { match: () => false } }
  ),
}));

const selectorMock = vi.mocked(lastLoadedRepositorySelector);
const thunkMock = vi.mocked(loreResolveCurrentUser);

const repository = (overrides: Partial<SliceRepository>): SliceRepository =>
  ({
    id: "repo-1",
    repositoryPath: "/repos/one",
    ...overrides,
  }) as SliceRepository;

// The middleware fires the thunk and swallows rejections, so dispatch has to
// hand back an unwrappable promise the way the real dispatch does.
const runLoad = () => {
  const dispatch = vi.fn(() => ({ unwrap: () => Promise.resolve() }));
  const storeApi = {
    dispatch,
    getState: () => ({}) as RootState,
  } as unknown as MiddlewareAPI<AppDispatch, RootState>;

  void usersResolverMiddleware(storeApi)(vi.fn())(
    loreLoadRepository.fulfilled(
      undefined as never,
      "request-1",
      undefined as never
    )
  );

  return dispatch;
};

describe("usersResolverMiddleware — current user resolution on load", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("resolves the current user on an authless server with a remote", () => {
    selectorMock.mockReturnValue(
      repository({ isAuthless: true, isLocalOnly: false })
    );

    runLoad();

    expect(thunkMock).toHaveBeenCalledWith({
      path: "/repos/one",
      repositoryId: "repo-1",
    });
  });

  it("skips a server that has auth — the remote directory resolves names there", () => {
    selectorMock.mockReturnValue(
      repository({ isAuthless: false, isLocalOnly: false })
    );

    runLoad();

    expect(thunkMock).not.toHaveBeenCalled();
  });

  // A local-only repo already renders every author as the current user, and its
  // placeholder remote would hang the call.
  it("skips a local-only repo even when it is flagged authless", () => {
    selectorMock.mockReturnValue(
      repository({ isAuthless: true, isLocalOnly: true })
    );

    runLoad();

    expect(thunkMock).not.toHaveBeenCalled();
  });

  it("skips when no repository has loaded yet", () => {
    selectorMock.mockReturnValue(undefined);

    runLoad();

    expect(thunkMock).not.toHaveBeenCalled();
  });
});

const runRevisionHistory = (arg: Record<string, unknown>) => {
  const storeApi = {
    dispatch: vi.fn(),
    getState: () =>
      ({ router: { location: { pathname: "/" } } }) as unknown as RootState,
  } as unknown as MiddlewareAPI<AppDispatch, RootState>;

  void usersResolverMiddleware(storeApi)(vi.fn())(
    loreRevisionHistory.fulfilled(undefined as never, "request-1", arg as never)
  );
};

describe("usersResolverMiddleware — revision history user resolution", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(lastLoadedRepositoryRevisionsSelector).mockReturnValue([
      {
        metadata: { "committed-by": "user-1" },
      },
    ] as unknown as ReturnType<typeof lastLoadedRepositoryRevisionsSelector>);
    vi.mocked(revisionsHistoryBranchPointUserSelector).mockReturnValue({
      userId: "",
    } as unknown as ReturnType<typeof revisionsHistoryBranchPointUserSelector>);
    vi.mocked(revisionsHistorySelectedBranchIdSelector).mockReturnValue(
      "branch-selected" as unknown as ReturnType<
        typeof revisionsHistorySelectedBranchIdSelector
      >
    );
    selectorMock.mockReturnValue(repository({ isLocalOnly: false }));
  });

  it("requests users for a fetch of the selected branch", () => {
    runRevisionHistory({ branchKey: "branch-selected" });

    expect(requestUsersMock).toHaveBeenCalledWith(
      expect.anything(),
      { id: "repo-1", repositoryPath: "/repos/one" },
      new Set(["user-1"])
    );
  });

  // The Branch Explorer fetches one branch at a time, but the middleware only
  // reads the selected branch's revisions — a sibling fetch contributes nothing.
  it("skips a fetch for a branch that is not the selected one", () => {
    runRevisionHistory({ branchKey: "branch-other" });

    expect(requestUsersMock).not.toHaveBeenCalled();
  });

  // Load-more passes only fromRevision, so the key is undefined and the
  // fulfillment still belongs to the selected branch.
  it("still requests users when no branch key was passed", () => {
    runRevisionHistory({ fromRevision: "rev-9" });

    expect(requestUsersMock).toHaveBeenCalledTimes(1);
  });

  it("skips a local-only repository", () => {
    selectorMock.mockReturnValue(repository({ isLocalOnly: true }));

    runRevisionHistory({ branchKey: "branch-selected" });

    expect(requestUsersMock).not.toHaveBeenCalled();
  });
});
