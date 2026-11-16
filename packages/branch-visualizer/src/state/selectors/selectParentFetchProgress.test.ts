// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, it, expect } from "vitest";

import { selectParentFetchProgress } from "./selectParentFetchProgress";

import type { RootState } from "../store";

const buildState = (
  parentFetchPending: Record<string, true>,
  parentFetchTotal: number
) =>
  ({
    revisionsSlice: { parentFetchPending, parentFetchTotal },
  }) as unknown as RootState;

describe("selectParentFetchProgress", () => {
  const resultFunc = selectParentFetchProgress.resultFunc;

  it("returns zeroes when no parent fetch is in flight", () => {
    expect(resultFunc({}, 0)).toEqual({ pending: 0, total: 0 });
  });

  it("counts the pending command ids against the frozen total", () => {
    expect(resultFunc({ "cmd-2": true, "cmd-3": true }, 5)).toEqual({
      pending: 2,
      total: 5,
    });
  });

  it("reports every fetch pending while the burst is starting", () => {
    expect(resultFunc({ "cmd-1": true }, 1)).toEqual({
      pending: 1,
      total: 1,
    });
  });

  it("keeps a stable result identity while inputs are unchanged", () => {
    const state = buildState({ "cmd-1": true }, 2);

    expect(selectParentFetchProgress(state)).toBe(
      selectParentFetchProgress(state)
    );
  });
});
