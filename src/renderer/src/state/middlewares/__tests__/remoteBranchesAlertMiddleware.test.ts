// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from "vitest";

import { isRemoteBranchListingEnabledSelector } from "../../selectors/branchFilterSelector";
import { lastLoadedRepositorySelector } from "../../selectors/lastLoadedRepositorySelector";
import {
  addAlertBanner,
  removeAlertBanner,
} from "../../slices/alertBannersSlice";
import { dispatchBranchListRefresh } from "../branchListRefreshRules";
import {
  REMOTE_BRANCHES_FAILED_ALERT_ID,
  remoteBranchesAlertMiddleware,
} from "../remoteBranchesAlertMiddleware";
import { SIGNED_OUT_ALERT_ID } from "../signedOutAlertMiddleware";

import type { IAlertBanner } from "../../slices/alertBannersSlice";
import type { AppDispatch, RootState } from "../../store";
import type { MiddlewareAPI } from "@reduxjs/toolkit";

vi.mock("../../selectors/lastLoadedRepositorySelector", () => ({
  lastLoadedRepositorySelector: vi.fn(),
}));
vi.mock("../../selectors/branchFilterSelector", () => ({
  isRemoteBranchListingEnabledSelector: vi.fn(),
}));
vi.mock("../branchListRefreshRules", () => ({
  branchListRefreshRule: vi.fn((trigger: string) => ({ trigger })),
  dispatchBranchListRefresh: vi.fn(),
}));

const repo = { id: "repo-1", repositoryPath: "/repo" };

const arg = (location: "local" | "remote", path = "/repo") => ({
  repositoryId: "repo-1",
  path,
  location,
});

const rejected = (
  location: "local" | "remote" = "remote",
  errorName = "Error",
  path = "/repo"
) => ({
  type: "lore/branchList/rejected",
  meta: { requestId: "r", arg: arg(location, path) },
  error: { name: errorName, message: "offline" },
});

const fulfilled = (location: "local" | "remote" = "remote") => ({
  type: "lore/branchList/fulfilled",
  meta: { requestId: "r", arg: arg(location) },
});

const setup = (initialAlerts: IAlertBanner[] = []) => {
  const alerts: IAlertBanner[] = [...initialAlerts];
  // The remote error the slice holds when a listing fulfils; a cache hit leaves it set.
  const remote = { error: null as string | null };
  const dispatch = vi.fn((action: unknown) => {
    if (addAlertBanner.match(action as never)) {
      const banner = (action as { payload: IAlertBanner }).payload;
      if (!alerts.some((a) => a.id === banner.id)) alerts.push(banner);
    } else if (removeAlertBanner.match(action as never)) {
      const id = (action as { payload: string }).payload;
      const index = alerts.findIndex((a) => a.id === id);
      if (index >= 0) alerts.splice(index, 1);
    }
    return action;
  });
  const storeApi = {
    dispatch,
    getState: () =>
      ({
        alertBanners: { alerts },
        branches: { list: { "repo-1": { listStatus: { remote } } } },
      }) as unknown as RootState,
  } as unknown as MiddlewareAPI<AppDispatch, RootState>;
  const next = vi.fn();
  const middleware = remoteBranchesAlertMiddleware(storeApi)(next);
  // Mirrors the real store: the reducer runs inside next, before the
  // middleware sees the result.
  const invoke = (action: unknown) => {
    next.mockImplementationOnce((a: unknown) => {
      if (removeAlertBanner.match(a as never)) {
        const id = (a as { payload: string }).payload;
        const index = alerts.findIndex((x) => x.id === id);
        if (index >= 0) alerts.splice(index, 1);
      }
      return a;
    });
    return middleware(action);
  };
  const ours = () =>
    alerts.filter((a) => a.id === REMOTE_BRANCHES_FAILED_ALERT_ID);
  return { alerts, dispatch, invoke, ours, remote };
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(lastLoadedRepositorySelector).mockReturnValue(repo as never);
  vi.mocked(isRemoteBranchListingEnabledSelector).mockReturnValue(true);
});

describe("remoteBranchesAlertMiddleware", () => {
  it("shows exactly one warning banner for a rejected remote listing", () => {
    const { invoke, ours } = setup();
    invoke(rejected());

    expect(ours()).toHaveLength(1);
    expect(ours()[0]).toMatchObject({
      status: "warning",
      message: "Couldn't refresh remote branches.",
    });
  });

  it("does not add a second banner on a second failure", () => {
    const { invoke, ours, dispatch } = setup();
    invoke(rejected());
    invoke(rejected());

    expect(ours()).toHaveLength(1);
    expect(
      dispatch.mock.calls.filter(([a]) => addAlertBanner.match(a as never))
    ).toHaveLength(2);
  });

  it("removes the banner when a remote listing succeeds", () => {
    const { invoke, ours } = setup();
    invoke(rejected());
    invoke(fulfilled());

    expect(ours()).toHaveLength(0);
  });

  it("removes the banner when Remote is turned off", () => {
    const { invoke, ours } = setup();
    invoke(rejected());
    vi.mocked(isRemoteBranchListingEnabledSelector).mockReturnValue(false);
    invoke({ type: "global/setBranchFilter" });

    expect(ours()).toHaveLength(0);
  });

  it("removes the banner when another repository is loaded", () => {
    const { invoke, ours } = setup();
    invoke(rejected());
    vi.mocked(lastLoadedRepositorySelector).mockReturnValue({
      id: "repo-2",
      repositoryPath: "/other",
    } as never);
    invoke({ type: "repositories/loaded" });

    expect(ours()).toHaveLength(0);
  });

  it("shows nothing while the signed-out banner is showing", () => {
    const { invoke, ours } = setup([
      { id: SIGNED_OUT_ALERT_ID, status: "warning", message: "signed out" },
    ]);
    invoke(rejected());

    expect(ours()).toHaveLength(0);
  });

  it("removes the banner when the signed-out banner appears after it", () => {
    const { alerts, invoke, ours } = setup();
    invoke(rejected());
    expect(ours()).toHaveLength(1);

    alerts.push({ id: SIGNED_OUT_ALERT_ID, status: "warning", message: "x" });
    invoke({ type: "alertBanners/addAlertBanner/other" });

    expect(ours()).toHaveLength(0);
  });

  it("ignores local listings", () => {
    const { invoke, ours } = setup();
    invoke(rejected("local"));

    expect(ours()).toHaveLength(0);
  });

  it("ignores an AbortError", () => {
    const { invoke, ours } = setup();
    invoke(rejected("remote", "AbortError"));

    expect(ours()).toHaveLength(0);
  });

  it("ignores a repository with no server", () => {
    vi.mocked(isRemoteBranchListingEnabledSelector).mockReturnValue(false);
    const { invoke, ours } = setup();
    invoke(rejected());

    expect(ours()).toHaveLength(0);
  });

  it("ignores a failure for a repository that is not the loaded one", () => {
    const { invoke, ours } = setup();
    invoke(rejected("remote", "Error", "/other"));

    expect(ours()).toHaveLength(0);
  });

  it("stays hidden after the user dismisses it until a success", () => {
    const { invoke, ours, dispatch } = setup();
    invoke(rejected());
    dispatch(removeAlertBanner(REMOTE_BRANCHES_FAILED_ALERT_ID));
    invoke(removeAlertBanner(REMOTE_BRANCHES_FAILED_ALERT_ID));
    expect(ours()).toHaveLength(0);

    invoke(rejected());
    expect(ours()).toHaveLength(0);

    invoke(fulfilled());
    invoke(rejected());
    expect(ours()).toHaveLength(1);
  });

  it("a cached result does not clear the banner while the error stands", () => {
    const { invoke, ours, remote } = setup();
    invoke(rejected());
    remote.error = "offline";
    invoke(fulfilled());

    expect(ours()).toHaveLength(1);
  });

  it("a dismissal applies to its repository only", () => {
    const { invoke, ours, dispatch } = setup();
    invoke(rejected());
    dispatch(removeAlertBanner(REMOTE_BRANCHES_FAILED_ALERT_ID));
    invoke(removeAlertBanner(REMOTE_BRANCHES_FAILED_ALERT_ID));

    vi.mocked(lastLoadedRepositorySelector).mockReturnValue({
      id: "repo-1",
      repositoryPath: "/other",
    } as never);
    invoke(rejected("remote", "Error", "/other"));

    expect(ours()).toHaveLength(1);
  });

  it("turning Remote off re-arms a dismissed banner", () => {
    const { invoke, ours, dispatch } = setup();
    invoke(rejected());
    dispatch(removeAlertBanner(REMOTE_BRANCHES_FAILED_ALERT_ID));
    invoke(removeAlertBanner(REMOTE_BRANCHES_FAILED_ALERT_ID));

    vi.mocked(isRemoteBranchListingEnabledSelector).mockReturnValue(false);
    invoke({ type: "global/setBranchFilter" });
    vi.mocked(isRemoteBranchListingEnabledSelector).mockReturnValue(true);
    invoke(rejected());

    expect(ours()).toHaveLength(1);
  });

  it("Retry removes the banner and dispatches a manual refresh", () => {
    const { invoke, ours } = setup();
    invoke(rejected());

    const link = ours()[0].link as unknown as {
      props: { onClick: (e: { preventDefault: () => void }) => void };
    };
    link.props.onClick({ preventDefault: vi.fn() });

    expect(ours()).toHaveLength(0);
    expect(dispatchBranchListRefresh).toHaveBeenCalledWith(
      expect.anything(),
      { id: "repo-1", repositoryPath: "/repo" },
      { trigger: "manual" },
      { userRequested: true }
    );

    invoke(rejected());
    expect(ours()).toHaveLength(1);
  });
});
