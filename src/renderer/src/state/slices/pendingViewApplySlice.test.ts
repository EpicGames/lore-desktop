// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { sliceTester } from "@renderer/utils/sliceTester";

import reducer, {
  clearPendingViewApply,
  initialState,
  setPendingViewApply,
} from "./pendingViewApplySlice";

import type { PendingViewApply } from "./pendingViewApplySlice";

const PENDING: PendingViewApply = {
  repositoryPath: "/repos/fortnite",
  repositoryId: "repo-1",
  view: { kind: "custom", name: null, rules: ["/Engine"] },
};

describe("pendingViewApplySlice", () => {
  const test = sliceTester(reducer);

  it("starts with nothing pending", () => {
    expect(initialState).toEqual({ pending: null });
  });

  it("setPendingViewApply records the in-flight apply", () => {
    test(initialState, setPendingViewApply(PENDING), { pending: PENDING });
  });

  it("setPendingViewApply overwrites a previous pending entry", () => {
    const other: PendingViewApply = {
      repositoryPath: "/repos/other",
      repositoryId: "repo-2",
      view: { kind: "whole", name: null, rules: [] },
    };
    test({ pending: PENDING }, setPendingViewApply(other), {
      pending: other,
    });
  });

  it("clearPendingViewApply clears it unconditionally", () => {
    test({ pending: PENDING }, clearPendingViewApply(), { pending: null });
  });

  it("clearPendingViewApply is a no-op when nothing is pending", () => {
    test(initialState, clearPendingViewApply(), initialState);
  });
});
