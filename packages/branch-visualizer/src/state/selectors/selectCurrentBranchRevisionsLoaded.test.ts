// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, it, expect } from "vitest";

import { selectCurrentBranchRevisionsLoaded } from "./selectCurrentBranchRevisionsLoaded";

describe("selectCurrentBranchRevisionsLoaded", () => {
  const resultFunc = selectCurrentBranchRevisionsLoaded.resultFunc;
  const bothEnded = { local: true, remote: true };
  const noPending: Record<string, true> = {};

  it("falls back to all-loaded when there is no current branch", () => {
    const revisionsLoaded = {
      local: { "branch-1": true },
      remote: { "branch-2": false },
    };
    expect(resultFunc(revisionsLoaded, bothEnded, noPending, null, false)).toBe(
      false
    );
    expect(resultFunc(revisionsLoaded, bothEnded, noPending, null, true)).toBe(
      true
    );
  });

  it("falls back to all-loaded when the current branch has no entries", () => {
    const revisionsLoaded = {
      local: { "branch-1": true },
      remote: {},
    };
    expect(
      resultFunc(revisionsLoaded, bothEnded, noPending, "unknown-branch", false)
    ).toBe(false);
  });

  it("returns true when the current branch is loaded but others are not", () => {
    const revisionsLoaded = {
      local: { current: true, "branch-2": false },
      remote: { "branch-3": false },
    };
    expect(
      resultFunc(revisionsLoaded, bothEnded, noPending, "current", false)
    ).toBe(true);
  });

  it("returns false when the current branch is not loaded", () => {
    const revisionsLoaded = {
      local: { current: false, "branch-2": true },
      remote: {},
    };
    expect(
      resultFunc(revisionsLoaded, bothEnded, noPending, "current", false)
    ).toBe(false);
  });

  it("requires every location that tracks the current branch to be loaded", () => {
    const partiallyLoaded = {
      local: { current: true },
      remote: { current: false },
    };
    expect(
      resultFunc(partiallyLoaded, bothEnded, noPending, "current", false)
    ).toBe(false);

    const bothLoaded = {
      local: { current: true },
      remote: { current: true },
    };
    expect(resultFunc(bothLoaded, bothEnded, noPending, "current", false)).toBe(
      true
    );
  });

  it("returns false until both BRANCH_LIST streams have ended", () => {
    const revisionsLoaded = { local: { current: true }, remote: {} };
    expect(
      resultFunc(
        revisionsLoaded,
        { local: false, remote: true },
        noPending,
        "current",
        false
      )
    ).toBe(false);
    expect(
      resultFunc(
        revisionsLoaded,
        { local: true, remote: false },
        noPending,
        "current",
        false
      )
    ).toBe(false);
  });

  it("returns false while a Path 3 BRANCH_INFO request is still pending", () => {
    const revisionsLoaded = { local: { current: true }, remote: {} };
    expect(
      resultFunc(
        revisionsLoaded,
        bothEnded,
        { "branch-1": true },
        "current",
        false
      )
    ).toBe(false);
  });

  it("is true whenever all branches are loaded", () => {
    const revisionsLoaded = {
      local: { current: true, "branch-2": true },
      remote: { "branch-3": true },
    };
    expect(
      resultFunc(revisionsLoaded, bothEnded, noPending, "current", true)
    ).toBe(true);
  });

  it("ignores inherited prototype members for prototype-named branches", () => {
    const revisionsLoaded = { local: {}, remote: {} };
    expect(
      resultFunc(revisionsLoaded, bothEnded, noPending, "toString", false)
    ).toBe(false);
  });
});
