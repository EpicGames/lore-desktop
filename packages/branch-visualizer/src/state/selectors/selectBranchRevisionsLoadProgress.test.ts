// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, it, expect } from "vitest";

import { selectBranchRevisionsLoadProgress } from "./selectBranchRevisionsLoadProgress";

describe("selectBranchRevisionsLoadProgress", () => {
  const resultFunc = selectBranchRevisionsLoadProgress.resultFunc;

  it("returns zeroes when no branches exist", () => {
    expect(resultFunc({ local: {}, remote: {} })).toEqual({
      current: 0,
      total: 0,
    });
  });

  it("counts loaded and total across local and remote", () => {
    const revisionsLoaded = {
      local: { "branch-1": true, "branch-2": false },
      remote: { "branch-3": true, "branch-4": false, "branch-5": true },
    };
    expect(resultFunc(revisionsLoaded)).toEqual({ current: 3, total: 5 });
  });

  it("returns current equal to total when every branch is loaded", () => {
    const revisionsLoaded = {
      local: { "branch-1": true },
      remote: { "branch-2": true },
    };
    expect(resultFunc(revisionsLoaded)).toEqual({ current: 2, total: 2 });
  });

  it("returns a zero current when nothing has loaded yet", () => {
    const revisionsLoaded = {
      local: { "branch-1": false },
      remote: { "branch-2": false },
    };
    expect(resultFunc(revisionsLoaded)).toEqual({ current: 0, total: 2 });
  });
});
