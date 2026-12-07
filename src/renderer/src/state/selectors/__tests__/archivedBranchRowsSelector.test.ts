// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { archivedBranchRowsSelector } from "../archivedBranchesSelector";

const entry = (id: string, name: string, extra = {}) =>
  ({ id, name, creator: "u1", category: "feature", ...extra }) as never;

describe("archivedBranchRowsSelector", () => {
  it("marks tombstones, skips live and personal ones, and sorts by name", () => {
    const rows = archivedBranchRowsSelector.resultFunc(
      [
        entry("b", "zeta"),
        entry("a", "alpha"),
        entry("live", "restored"),
        entry("p", "personal-1", { category: "personal" }),
      ],
      { live: entry("live", "restored") } as never,
      { u1: { name: "Ada" } } as never,
      true
    );

    expect(rows.map((row) => row.name)).toEqual(["alpha", "zeta"]);
    expect(rows[0]).toMatchObject({
      isArchived: true,
      "creator-username": "Ada",
    });
  });

  it("builds no rows while Archived is off", () => {
    expect(
      archivedBranchRowsSelector.resultFunc(
        [entry("a", "alpha")],
        {},
        undefined,
        false
      )
    ).toEqual([]);
  });
});
