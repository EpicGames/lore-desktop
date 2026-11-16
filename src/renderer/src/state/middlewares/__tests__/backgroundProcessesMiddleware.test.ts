// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// The FAILED-toast path must not fire for cancelled invokes. Branch/revision
// reads are cancellable since F3, so a branch switch rejects its superseded
// reads with an AbortError — gating the exemption to clone/scan made every
// switch flash a red "Aborted" failure toast and, 5s later, a warning banner.
// Found by driving the built app; pinned here.
//
// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from "vitest";

import { ProcessStatus } from "../../slices/backgroundProcessesSlice";
import { backgroundProcessesMiddleware } from "../backgroundProcessesMiddleware";

import type { AppDispatch, RootState } from "../../store";
import type { MiddlewareAPI } from "@reduxjs/toolkit";

const setup = () => {
  const dispatch = vi.fn();
  const storeApi = {
    dispatch,
    getState: vi.fn(() => ({}) as RootState),
  } as unknown as MiddlewareAPI<AppDispatch, RootState>;
  const invoke = backgroundProcessesMiddleware(storeApi)(vi.fn((a) => a));
  return { dispatch, invoke };
};

const rejected = (
  type: string,
  error: { name?: string; message?: string },
  requestId = "req-1"
) => ({
  type: `${type}/rejected`,
  meta: { requestId, arg: { showProgress: true } },
  error,
});

const dispatchedBanners = (dispatch: ReturnType<typeof vi.fn>) =>
  dispatch.mock.calls
    .map(([action]) => action)
    .filter((action) => action?.type?.includes("addAlertBanner"));

const dispatchedFailures = (dispatch: ReturnType<typeof vi.fn>) =>
  dispatch.mock.calls
    .map(([action]) => action)
    .filter(
      (action) =>
        action?.type?.includes("addBackgroundProcess") &&
        action.payload?.status === ProcessStatus.FAILED
    );

beforeEach(() => {
  vi.useFakeTimers();
});

describe("backgroundProcessesMiddleware — cancelled invokes", () => {
  // Every cancellable read that shows progress, plus the original two.
  const cancellable = [
    "lore/revisionHistory",
    "lore/branchList",
    "lore/repositoryScan",
    "lore/repositoryClone",
    "lore/loadRepository",
  ];

  it.each(cancellable)(
    "shows no FAILED state and no banner for a cancelled %s",
    async (type) => {
      const { dispatch, invoke } = setup();

      await invoke(rejected(type, { name: "AbortError", message: "Aborted" }));
      vi.runAllTimers();

      expect(dispatchedFailures(dispatch)).toEqual([]);
      expect(dispatchedBanners(dispatch)).toEqual([]);
    }
  );

  it("still surfaces a genuine failure as FAILED", async () => {
    const { dispatch, invoke } = setup();

    await invoke(
      rejected("lore/revisionHistory", {
        name: "Error",
        message: "connection refused",
      })
    );

    const failures = dispatchedFailures(dispatch);
    expect(failures).toHaveLength(1);
    expect(failures[0].payload.errorMessage).toBe("connection refused");
  });

  // Writes are structurally uncancellable: an AbortError on one means the
  // client gave up while the SDK kept running the write, which must surface
  // loudly rather than pass as a benign cancellation.
  it.each(["lore/revisionCommit", "lore/fileStage", "lore/branchMerge"])(
    "surfaces an aborted write %s as FAILED, not cancelled",
    async (type) => {
      const { dispatch, invoke } = setup();

      await invoke(rejected(type, { name: "AbortError", message: "Aborted" }));

      const failures = dispatchedFailures(dispatch);
      expect(failures).toHaveLength(1);
    }
  );
});

describe("backgroundProcessesMiddleware — duplicate dispatches", () => {
  // Two components dispatching the same read in one tick (the Branches tab and
  // the header's branch switcher) fail together with the same error. One shared
  // banner id lets the slice collapse them into a single warning.
  it("gives duplicate failures of the same operation one banner id", async () => {
    const { dispatch, invoke } = setup();
    const error = { name: "Error", message: "connection refused" };

    await invoke(rejected("lore/branchList", error, "req-1"));
    await invoke(rejected("lore/branchList", error, "req-2"));
    vi.runAllTimers();

    const bannerIds = dispatchedBanners(dispatch).map(
      (action) => action.payload.id
    );
    expect(bannerIds).toHaveLength(2);
    expect(new Set(bannerIds).size).toBe(1);
    expect(bannerIds[0]).not.toBe("req-1");
  });
});

describe("backgroundProcessesMiddleware — clone label", () => {
  const pendingClone = (arg: Record<string, unknown>) => ({
    type: "lore/repositoryClone/pending",
    meta: { requestId: "req-1", arg: { showProgress: true, ...arg } },
  });

  const addedRow = (dispatch: ReturnType<typeof vi.fn>) =>
    dispatch.mock.calls
      .map(([action]) => action)
      .find((action) => action?.type?.includes("addBackgroundProcess"))
      ?.payload;

  it("names the repository so concurrent clones can be told apart", async () => {
    const { dispatch, invoke } = setup();

    await invoke(pendingClone({ repositoryName: "org/my-repo" }));

    expect(addedRow(dispatch)).toMatchObject({
      messageKey: "clone.toast.cloningRepository",
      messageParams: { repositoryName: "org/my-repo" },
    });
  });

  it("falls back to the generic label without a repository name", async () => {
    const { dispatch, invoke } = setup();

    await invoke(pendingClone({}));

    const row = addedRow(dispatch);
    expect(row.messageKey).toBe("clone.toast.cloning");
    expect(row.messageParams).toBeUndefined();
  });
});
