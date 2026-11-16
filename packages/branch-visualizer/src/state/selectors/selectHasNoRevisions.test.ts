// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { selectHasNoRevisions } from "./selectHasNoRevisions";

import type { IRevisionData } from "../slices/revisionsSlice";

describe("selectHasNoRevisions", () => {
  const resultFunc = selectHasNoRevisions.resultFunc;
  const bothEnded = { local: true, remote: true };
  const noPending: Record<string, true> = {};
  const noBranches = { local: {}, remote: {} };
  const mainLoaded = { local: { main: true }, remote: {} };

  it("returns true for a repo with no branches once both lists ended", () => {
    expect(resultFunc(noBranches, bothEnded, noPending, {})).toBe(true);
  });

  it("returns true when every branch is loaded and none has revisions", () => {
    expect(resultFunc(mainLoaded, bothEnded, noPending, {})).toBe(true);
  });

  it("returns false until both branch lists have ended", () => {
    expect(
      resultFunc(noBranches, { local: true, remote: false }, noPending, {})
    ).toBe(false);
    expect(
      resultFunc(noBranches, { local: false, remote: true }, noPending, {})
    ).toBe(false);
  });

  it("returns false while a Path 3 BRANCH_INFO request is pending", () => {
    expect(resultFunc(mainLoaded, bothEnded, { main: true }, {})).toBe(false);
  });

  it("returns false while a branch is still loading", () => {
    const revisionsLoaded = { local: { main: true, other: false }, remote: {} };
    expect(resultFunc(revisionsLoaded, bothEnded, noPending, {})).toBe(false);
  });

  it("returns false once any revision is loaded", () => {
    const revisionsById = { "rev-1": {} as IRevisionData };
    expect(resultFunc(mainLoaded, bothEnded, noPending, revisionsById)).toBe(
      false
    );
  });
});
