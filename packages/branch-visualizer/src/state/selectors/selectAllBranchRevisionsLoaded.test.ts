// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, it, expect } from "vitest";

import { selectAllBranchRevisionsLoaded } from "./selectAllBranchRevisionsLoaded";

describe("selectAllBranchRevisionsLoaded", () => {
  const resultFunc = selectAllBranchRevisionsLoaded.resultFunc;
  const bothEnded = { local: true, remote: true };
  const noPending: Record<string, true> = {};

  it("returns false when no branches exist", () => {
    const revisionsLoaded = { local: {}, remote: {} };
    expect(resultFunc(revisionsLoaded, bothEnded, noPending)).toBe(false);
  });

  it("returns false when some branches are not loaded", () => {
    const revisionsLoaded = {
      local: { "branch-1": true, "branch-2": false },
      remote: {},
    };
    expect(resultFunc(revisionsLoaded, bothEnded, noPending)).toBe(false);
  });

  it("returns false when all local loaded but some remote not loaded", () => {
    const revisionsLoaded = {
      local: { "branch-1": true },
      remote: { "branch-2": false },
    };
    expect(resultFunc(revisionsLoaded, bothEnded, noPending)).toBe(false);
  });

  it("returns false when all remote loaded but some local not loaded", () => {
    const revisionsLoaded = {
      local: { "branch-1": false },
      remote: { "branch-2": true },
    };
    expect(resultFunc(revisionsLoaded, bothEnded, noPending)).toBe(false);
  });

  it("returns true when all branches are loaded", () => {
    const revisionsLoaded = {
      local: { "branch-1": true, "branch-2": true },
      remote: { "branch-3": true },
    };
    expect(resultFunc(revisionsLoaded, bothEnded, noPending)).toBe(true);
  });

  it("returns true when only local branches exist and all loaded", () => {
    const revisionsLoaded = {
      local: { "branch-1": true },
      remote: {},
    };
    expect(resultFunc(revisionsLoaded, bothEnded, noPending)).toBe(true);
  });

  it("returns true when only remote branches exist and all loaded", () => {
    const revisionsLoaded = {
      local: {},
      remote: { "branch-1": true, "branch-2": true },
    };
    expect(resultFunc(revisionsLoaded, bothEnded, noPending)).toBe(true);
  });

  it("returns false when single branch is not loaded", () => {
    const revisionsLoaded = {
      local: { "branch-1": false },
      remote: {},
    };
    expect(resultFunc(revisionsLoaded, bothEnded, noPending)).toBe(false);
  });

  it("returns false when LOCAL BRANCH_LIST_END has not arrived yet", () => {
    const revisionsLoaded = {
      local: { "branch-1": true },
      remote: { "branch-2": true },
    };
    expect(
      resultFunc(revisionsLoaded, { local: false, remote: true }, noPending)
    ).toBe(false);
  });

  it("returns false when REMOTE BRANCH_LIST_END has not arrived yet", () => {
    const revisionsLoaded = {
      local: { "branch-1": true },
      remote: { "branch-2": true },
    };
    expect(
      resultFunc(revisionsLoaded, { local: true, remote: false }, noPending)
    ).toBe(false);
  });

  it("returns false when neither BRANCH_LIST_END has arrived", () => {
    const revisionsLoaded = {
      local: { "branch-1": true },
      remote: { "branch-2": false },
    };
    expect(
      resultFunc(revisionsLoaded, { local: false, remote: false }, noPending)
    ).toBe(false);
  });

  it("returns false while a Path 3 BRANCH_INFO request is still pending", () => {
    const revisionsLoaded = {
      local: { "branch-1": true },
      remote: { "branch-2": true },
    };
    expect(resultFunc(revisionsLoaded, bothEnded, { "branch-1": true })).toBe(
      false
    );
  });

  it("returns true after all Path 3 BRANCH_INFO requests resolve", () => {
    const revisionsLoaded = {
      local: { "branch-1": true },
      remote: { "branch-2": true },
    };
    expect(resultFunc(revisionsLoaded, bothEnded, {})).toBe(true);
  });
});
