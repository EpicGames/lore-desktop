// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { isEmptyOrZeros } from "./isEmptyOrZeros";

describe("isEmptyOrZeros", () => {
  it("returns true for empty string", () => {
    expect(isEmptyOrZeros("")).toBe(true);
  });

  it("returns true for single zero", () => {
    expect(isEmptyOrZeros("0")).toBe(true);
  });

  it("returns true for multiple zeros", () => {
    expect(isEmptyOrZeros("0000000000")).toBe(true);
  });

  it("returns true for long string of zeros", () => {
    expect(isEmptyOrZeros("00000000000000000000000000000000")).toBe(true);
  });

  it("returns false for non-zero digit", () => {
    expect(isEmptyOrZeros("1")).toBe(false);
  });

  it("returns false for zeros with non-zero digit at end", () => {
    expect(isEmptyOrZeros("0001")).toBe(false);
  });

  it("returns false for zeros with non-zero digit at start", () => {
    expect(isEmptyOrZeros("1000")).toBe(false);
  });

  it("returns false for letter", () => {
    expect(isEmptyOrZeros("a")).toBe(false);
  });

  it("returns false for uuid format with dashes", () => {
    expect(isEmptyOrZeros("00000000-0000-0000-0000-000000000000")).toBe(false);
  });

  it("returns false for mixed alphanumeric", () => {
    expect(isEmptyOrZeros("abc123")).toBe(false);
  });

  it("returns false for hex string", () => {
    expect(isEmptyOrZeros("beef")).toBe(false);
  });
});
