// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { selectRevealedArchivedBranchIds } from "./selectRevealedArchivedBranchIds";

import type { RootState } from "../store";

const createState = (
  revealed: string[],
  archivedIds: string[],
  viewedBranchId: string | null
): RootState =>
  ({
    branchesSlice: {
      revealedArchivedBranchIds: revealed,
      archivedBranches: Object.fromEntries(archivedIds.map((id) => [id, {}])),
      viewedBranchId,
    },
  }) as unknown as RootState;

describe("selectRevealedArchivedBranchIds", () => {
  it("adds a viewed hidden archived branch after the sticky list", () => {
    const state = createState(["a"], ["a", "b"], "b");
    expect(selectRevealedArchivedBranchIds(state)).toEqual(["a", "b"]);
  });

  it("does not duplicate a viewed branch that is already sticky", () => {
    const state = createState(["a", "b"], ["a", "b"], "b");
    expect(selectRevealedArchivedBranchIds(state)).toEqual(["a", "b"]);
  });

  it("ignores a viewed branch that is not archived", () => {
    const state = createState(["a"], ["a"], "active");
    expect(selectRevealedArchivedBranchIds(state)).toEqual(["a"]);
  });

  it("returns the raw list reference when nothing is added", () => {
    const state = createState(["a"], ["a"], null);
    expect(selectRevealedArchivedBranchIds(state)).toBe(
      state.branchesSlice.revealedArchivedBranchIds
    );
  });

  it("keeps the same result while inputs are unchanged", () => {
    const state = createState([], ["b"], "b");
    expect(selectRevealedArchivedBranchIds(state)).toBe(
      selectRevealedArchivedBranchIds(state)
    );
  });

  it("ignores a prototype-key viewed ID without an archived entry", () => {
    const state = createState(["a"], ["a"], "toString");
    expect(selectRevealedArchivedBranchIds(state)).toEqual(["a"]);
  });
});
