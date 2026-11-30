// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { MAX_LISTING_DEPTH, clampListingDepth } from "./listingDepth";

describe("clampListingDepth", () => {
  it("passes the depths the renderer uses", () => {
    expect(clampListingDepth(0)).toBe(0);
    expect(clampListingDepth(1)).toBe(1);
  });

  it("clamps a deeper request", () => {
    expect(clampListingDepth(50)).toBe(MAX_LISTING_DEPTH);
    expect(clampListingDepth(Infinity)).toBe(0);
  });

  it("reads anything that is not a usable number as zero", () => {
    expect(clampListingDepth(-3)).toBe(0);
    expect(clampListingDepth(Number.NaN)).toBe(0);
    expect(clampListingDepth("9")).toBe(0);
    expect(clampListingDepth(undefined)).toBe(0);
    expect(clampListingDepth(0.9)).toBe(0);
  });
});
