// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, it, expect } from "vitest";

import { formatDate } from "./formatDate";

describe("formatDate", () => {
  it("returns 'Unknown' for undefined", () => {
    expect(formatDate(undefined)).toBe("Unknown");
  });

  it("returns 'Unknown' for null", () => {
    expect(formatDate(null as unknown as Date)).toBe("Unknown");
  });

  it("formats valid dates correctly", () => {
    const date = new Date("2024-01-15T14:30:45");
    const result = formatDate(date);
    expect(result).toMatch(/Jan 15, 2024 \d{2}:\d{2}:\d{2}/);
  });

  it("formats date at midnight", () => {
    const date = new Date("2024-12-25T00:00:00");
    const result = formatDate(date);
    expect(result).toMatch(/Dec 25, 2024 00:00:00/);
  });

  it("formats date at end of day", () => {
    const date = new Date("2024-06-30T23:59:59");
    const result = formatDate(date);
    expect(result).toMatch(/Jun 30, 2024 23:59:59/);
  });

  it("handles different months", () => {
    expect(formatDate(new Date("2024-01-01T12:00:00"))).toMatch(/Jan 1, 2024/);
    expect(formatDate(new Date("2024-02-01T12:00:00"))).toMatch(/Feb 1, 2024/);
    expect(formatDate(new Date("2024-03-01T12:00:00"))).toMatch(/Mar 1, 2024/);
    expect(formatDate(new Date("2024-04-01T12:00:00"))).toMatch(/Apr 1, 2024/);
    expect(formatDate(new Date("2024-05-01T12:00:00"))).toMatch(/May 1, 2024/);
    expect(formatDate(new Date("2024-06-01T12:00:00"))).toMatch(/Jun 1, 2024/);
    expect(formatDate(new Date("2024-07-01T12:00:00"))).toMatch(/Jul 1, 2024/);
    expect(formatDate(new Date("2024-08-01T12:00:00"))).toMatch(/Aug 1, 2024/);
    expect(formatDate(new Date("2024-09-01T12:00:00"))).toMatch(/Sep 1, 2024/);
    expect(formatDate(new Date("2024-10-01T12:00:00"))).toMatch(/Oct 1, 2024/);
    expect(formatDate(new Date("2024-11-01T12:00:00"))).toMatch(/Nov 1, 2024/);
    expect(formatDate(new Date("2024-12-01T12:00:00"))).toMatch(/Dec 1, 2024/);
  });

  it("returns 'Unknown' for invalid date", () => {
    const invalidDate = new Date("invalid");
    expect(formatDate(invalidDate)).toBe("Unknown");
  });

  it("handles Date objects correctly", () => {
    const date = new Date(2024, 0, 15, 14, 30, 45); // Month is 0-indexed
    const result = formatDate(date);
    expect(result).toMatch(/Jan 15, 2024 14:30:45/);
  });

  it("handles dates from string input", () => {
    const date = new Date("2024-03-20T10:15:30Z");
    const result = formatDate(date);
    expect(result).toContain("Mar 20, 2024");
  });
});
