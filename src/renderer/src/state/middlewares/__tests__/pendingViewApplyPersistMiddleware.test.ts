// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  clearPendingViewApply,
  setPendingViewApply,
} from "../../slices/pendingViewApplySlice";
import { pendingViewApplyPersistMiddleware } from "../pendingViewApplyPersistMiddleware";

import type { AppDispatch, RootState } from "../../store";
import type { MiddlewareAPI } from "@reduxjs/toolkit";

const statePersistMock = vi.fn();

vi.mock("../../statePersistor", () => ({
  statePersist: () => statePersistMock(),
}));

const PENDING = {
  repositoryPath: "/repos/fortnite",
  repositoryId: "repo-1",
  view: { kind: "custom" as const, name: null, rules: ["/Engine"] },
};

function makeStoreApi() {
  const dispatch = vi.fn();
  const storeApi = {
    getState: vi.fn(() => ({}) as RootState),
    dispatch,
  } as unknown as MiddlewareAPI<AppDispatch, RootState>;
  return storeApi;
}

beforeEach(() => {
  statePersistMock.mockReset();
});

describe("pendingViewApplyPersistMiddleware", () => {
  it("flushes immediately when a pending apply is set", () => {
    const next = vi.fn();
    const invoke = pendingViewApplyPersistMiddleware(makeStoreApi())(next);

    invoke(setPendingViewApply(PENDING));

    expect(next).toHaveBeenCalledWith(setPendingViewApply(PENDING));
    expect(statePersistMock).toHaveBeenCalledTimes(1);
  });

  it("flushes immediately when the pending apply is cleared", () => {
    const next = vi.fn();
    const invoke = pendingViewApplyPersistMiddleware(makeStoreApi())(next);

    invoke(clearPendingViewApply());

    expect(next).toHaveBeenCalledWith(clearPendingViewApply());
    expect(statePersistMock).toHaveBeenCalledTimes(1);
  });

  it("does not flush for unrelated actions", () => {
    const next = vi.fn();
    const invoke = pendingViewApplyPersistMiddleware(makeStoreApi())(next);

    invoke({ type: "some/otherAction" });

    expect(next).toHaveBeenCalledWith({ type: "some/otherAction" });
    expect(statePersistMock).not.toHaveBeenCalled();
  });
});
