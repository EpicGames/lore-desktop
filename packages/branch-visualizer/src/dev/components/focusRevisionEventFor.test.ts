// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { focusRevisionEventFor } from "./focusRevisionEventFor.js";
import { archivedBranchFixture } from "../utils/fixtures/archivedBranchFixture.js";

describe("focusRevisionEventFor", () => {
  it("returns tagName focusRevision with the branch id and its newest revision id; throws for an unknown branch", () => {
    expect(focusRevisionEventFor(archivedBranchFixture, "feature-a")).toEqual({
      tagName: "focusRevision",
      data: { branchId: "feature-a", revisionId: "a2" },
    });
    expect(focusRevisionEventFor(archivedBranchFixture, "main")).toEqual({
      tagName: "focusRevision",
      data: { branchId: "main", revisionId: "m2" },
    });
    expect(() => focusRevisionEventFor(archivedBranchFixture, "nope")).toThrow(
      /nope/
    );
  });
});
