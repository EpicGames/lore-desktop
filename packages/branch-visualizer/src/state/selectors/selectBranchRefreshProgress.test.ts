// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, it, expect } from "vitest";

import { selectBranchRefreshProgress } from "./selectBranchRefreshProgress";

import type { RootState } from "../store";

const buildState = (
  branchRefreshPending: Record<string, true>,
  branchRefreshTotal: number
) =>
  ({
    revisionsSlice: { branchRefreshPending, branchRefreshTotal },
  }) as unknown as RootState;

describe("selectBranchRefreshProgress", () => {
  const resultFunc = selectBranchRefreshProgress.resultFunc;

  it("returns zeroes when no refresh is in flight", () => {
    expect(resultFunc({}, 0)).toEqual({ current: 0, total: 0 });
  });

  it("counts landed fetches as total minus pending", () => {
    expect(resultFunc({ "local:branch-2": true }, 3)).toEqual({
      current: 2,
      total: 3,
    });
  });

  it("counts the local and remote fetch of one branch separately", () => {
    expect(
      resultFunc({ "local:branch-1": true, "remote:branch-1": true }, 2)
    ).toEqual({ current: 0, total: 2 });
  });

  it("keeps a stable result identity while inputs are unchanged", () => {
    const state = buildState({ "local:branch-1": true }, 2);

    expect(selectBranchRefreshProgress(state)).toBe(
      selectBranchRefreshProgress(state)
    );
  });
});
