// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getFormattedDate } from "./getFormattedDate";

const NOW = new Date("2026-09-01T12:00:00Z");

describe("getFormattedDate", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("formats dates under a month as relative", () => {
    expect(getFormattedDate(new Date("2026-08-29T12:00:00Z").getTime())).toBe(
      "3 days ago"
    );
  });

  // Calendar-month arithmetic would call Aug 31 → Sep 1 a month apart.
  it("keeps a next-day date relative across a month boundary", () => {
    expect(getFormattedDate(new Date("2026-08-31T12:00:00Z").getTime())).toBe(
      "1 day ago"
    );
  });

  it("drops the year for an older date in the current year", () => {
    expect(getFormattedDate(new Date("2026-03-14T12:00:00Z").getTime())).toBe(
      "Mar 14"
    );
  });

  it("carries the year for a date in another year", () => {
    expect(getFormattedDate(new Date("2024-08-06T12:00:00Z").getTime())).toBe(
      "Aug 6, 2024"
    );
  });

  it("distinguishes same-day-and-month dates years apart", () => {
    const older = getFormattedDate(new Date("2024-08-06T12:00:00Z").getTime());
    const newer = getFormattedDate(new Date("2025-08-06T12:00:00Z").getTime());
    expect(older).not.toBe(newer);
  });
});
