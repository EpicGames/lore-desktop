// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Tests for branchMergeAlertMiddleware's merge-success banner trigger.
//
// A clean merge (expectedConflictsCount 0 or null) shows the "Branch has been
// merged" banner; a conflict merge (expectedConflictsCount > 0) stays silent
// because conflictAlertMiddleware surfaces that case instead.
//
// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from "vitest";

import { loreBranchMerge } from "../../actions/loreBranchMerge";
import {
  addAlertBanner,
  removeAlertBanner,
} from "../../slices/alertBannersSlice";

import type { AppDispatch, RootState } from "../../store";
import type { Middleware, MiddlewareAPI } from "@reduxjs/toolkit";

vi.mock("@renderer/utils/i18n", () => ({
  default: { t: (key: string) => key },
}));

// The middleware keeps module-level state (lastMergeAlertId) so back-to-back
// merges can drop the previous banner. Re-import it fresh per test so that
// state doesn't leak across cases and make them order-dependent.
let branchMergeAlertMiddleware: Middleware;

function makeStoreApi(expectedConflictsCount: number | null) {
  const dispatch = vi.fn();
  const storeApi = {
    getState: vi.fn(
      () =>
        ({
          branches: { expectedConflictsCount },
        }) as unknown as RootState
    ),
    dispatch,
  } as unknown as MiddlewareAPI<AppDispatch, RootState>;
  return { storeApi, dispatch };
}

function mergeFulfilled(requestId = "req-1") {
  return loreBranchMerge.fulfilled(undefined, requestId, {
    repositoryId: "repo-1",
    repositoryPath: "/repo",
    branch: "feature",
    message: "merge",
  });
}

describe("branchMergeAlertMiddleware", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    vi.resetModules();
    ({ branchMergeAlertMiddleware } =
      await import("../branchMergeAlertMiddleware"));
  });

  it("shows the success banner after a clean merge", () => {
    const { storeApi, dispatch } = makeStoreApi(0);
    const next = vi.fn();

    branchMergeAlertMiddleware(storeApi)(next)(mergeFulfilled());

    // First merge: no previous banner to drop, so only addAlertBanner fires.
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatch).toHaveBeenCalledWith(
      addAlertBanner({
        id: "branch-merge-success-req-1",
        status: "informational",
        message: "branches.banner.merged",
        autoDismissMs: 5000,
      })
    );
  });

  it("shows the banner when expectedConflictsCount is null (clean plugin merge)", () => {
    const { storeApi, dispatch } = makeStoreApi(null);
    const next = vi.fn();

    branchMergeAlertMiddleware(storeApi)(next)(mergeFulfilled());

    expect(dispatch).toHaveBeenCalledWith(
      addAlertBanner({
        id: "branch-merge-success-req-1",
        status: "informational",
        message: "branches.banner.merged",
        autoDismissMs: 5000,
      })
    );
  });

  it("drops the previous banner on a back-to-back merge", () => {
    const { storeApi, dispatch } = makeStoreApi(0);
    const next = vi.fn();
    const run = branchMergeAlertMiddleware(storeApi)(next);

    run(mergeFulfilled("req-1"));
    run(mergeFulfilled("req-2"));

    // Second merge drops the first banner before mounting a fresh one so the
    // dismiss timer restarts instead of the banners stacking.
    expect(dispatch).toHaveBeenCalledWith(
      removeAlertBanner("branch-merge-success-req-1")
    );
    expect(dispatch).toHaveBeenCalledWith(
      addAlertBanner({
        id: "branch-merge-success-req-2",
        status: "informational",
        message: "branches.banner.merged",
        autoDismissMs: 5000,
      })
    );
  });

  it("stays silent after a merge with conflicts", () => {
    const { storeApi, dispatch } = makeStoreApi(2);
    const next = vi.fn();

    branchMergeAlertMiddleware(storeApi)(next)(mergeFulfilled());

    expect(dispatch).not.toHaveBeenCalled();
  });

  it("ignores unrelated actions", () => {
    const { storeApi, dispatch } = makeStoreApi(0);
    const next = vi.fn();

    branchMergeAlertMiddleware(storeApi)(next)({ type: "some/other" });

    expect(dispatch).not.toHaveBeenCalled();
  });

  it("passes the action through to next", () => {
    const { storeApi } = makeStoreApi(0);
    const next = vi.fn();
    const action = mergeFulfilled();

    branchMergeAlertMiddleware(storeApi)(next)(action);

    expect(next).toHaveBeenCalledWith(action);
  });
});
