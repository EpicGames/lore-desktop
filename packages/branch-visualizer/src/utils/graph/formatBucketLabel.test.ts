// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { formatBucketLabel } from "./formatBucketLabel";
import i18nInstance from "../../config/i18n";

import type { IDateBucketRange } from "./formatBucketLabel";

const day = (year: number, month: number, date: number) =>
  new Date(year, month - 1, date);

const range = (start: Date, end: Date): IDateBucketRange => ({
  startDay: start,
  endDay: end,
});

// Intl wraps range separators in U+2009 thin spaces, not ASCII spaces.
const dayRange = (locale: string, start: Date, end: Date) =>
  new Intl.DateTimeFormat(locale, {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).formatRange(start, end);

const dayLabel = (locale: string, date: Date) =>
  new Intl.DateTimeFormat(locale, {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);

describe("formatBucketLabel", () => {
  it("formats a single day", () => {
    const bucket = range(day(2024, 8, 3), day(2024, 8, 3));
    expect(formatBucketLabel(bucket, "en-US")).toBe("Aug 3, 2024");
  });

  it("formats a same-month day range with en-US's own range punctuation", () => {
    const start = day(2024, 8, 3);
    const end = day(2024, 8, 5);
    const bucket = range(start, end);
    expect(formatBucketLabel(bucket, "en-US")).toBe(
      "Aug 3\u2009\u2013\u20095, 2024"
    );
  });

  it("formats a cross-month day range within the same year", () => {
    const start = day(2024, 7, 30);
    const end = day(2024, 8, 1);
    const bucket = range(start, end);
    expect(formatBucketLabel(bucket, "en-US")).toBe(
      "Jul 30\u2009\u2013\u2009Aug 1, 2024"
    );
  });

  it("formats a cross-year day range with both years shown", () => {
    const start = day(2024, 12, 30);
    const end = day(2025, 1, 1);
    const bucket = range(start, end);
    expect(formatBucketLabel(bucket, "en-US")).toBe(
      "Dec 30, 2024\u2009\u2013\u2009Jan 1, 2025"
    );
  });

  it("formats a full calendar month", () => {
    const bucket = range(day(2024, 8, 1), day(2024, 8, 31));
    expect(formatBucketLabel(bucket, "en-US")).toBe("August 2024");
  });

  it("formats a full multi-month span", () => {
    const start = day(2024, 8, 1);
    const end = day(2024, 9, 30);
    const bucket = range(start, end);
    expect(formatBucketLabel(bucket, "en-US")).toBe(
      "Aug\u2009\u2013\u2009Sep 2024"
    );
  });

  it("formats a full calendar year", () => {
    const bucket = range(day(2024, 1, 1), day(2024, 12, 31));
    expect(formatBucketLabel(bucket, "en-US")).toBe("2024");
  });

  it("never includes a weekday name in any form", () => {
    const buckets = [
      range(day(2024, 8, 3), day(2024, 8, 3)),
      range(day(2024, 8, 3), day(2024, 8, 5)),
      range(day(2024, 8, 4), day(2024, 8, 10)),
      range(day(2024, 8, 1), day(2024, 8, 31)),
      range(day(2024, 1, 1), day(2024, 12, 31)),
    ];
    const weekdayPattern = /Sun|Mon|Tue|Wed|Thu|Fri|Sat/;
    for (const bucket of buckets) {
      expect(formatBucketLabel(bucket, "en-US")).not.toMatch(weekdayPattern);
    }
  });

  describe("locale-driven week start (no hardcoded weekday map)", () => {
    it("snaps to a Sunday-Saturday week under en-US", () => {
      // 2024-08-04 is a Sunday, matching en-US's Intl.Locale week-start.
      const bucket = range(day(2024, 8, 4), day(2024, 8, 10));
      expect(formatBucketLabel(bucket, "en-US")).toBe(
        i18nInstance.t("dateAxis.weekOf", {
          lng: "en-US",
          date: dayLabel("en-US", day(2024, 8, 4)),
        })
      );
    });

    it("does not treat a Monday-start 7-day span as a week under en-US", () => {
      // 2024-08-05 is a Monday: 7 days from there don't align to en-US's Sunday start.
      const start = day(2024, 8, 5);
      const end = day(2024, 8, 11);
      const bucket = range(start, end);
      expect(formatBucketLabel(bucket, "en-US")).toBe(
        dayRange("en-US", start, end)
      );
    });

    it("snaps to a Sunday-Saturday week under ja", () => {
      const bucket = range(day(2024, 8, 4), day(2024, 8, 10));
      expect(formatBucketLabel(bucket, "ja")).toBe(
        i18nInstance.t("dateAxis.weekOf", {
          lng: "ja",
          date: dayLabel("ja", day(2024, 8, 4)),
        })
      );
    });

    it("snaps to a Monday-Sunday week under en-GB", () => {
      // 2024-08-05 is a Monday, matching en-GB's Intl.Locale week-start.
      const bucket = range(day(2024, 8, 5), day(2024, 8, 11));
      expect(formatBucketLabel(bucket, "en-GB")).toBe(
        i18nInstance.t("dateAxis.weekOf", {
          lng: "en-GB",
          date: dayLabel("en-GB", day(2024, 8, 5)),
        })
      );
    });

    it("snaps to a Saturday-Friday week under ar", () => {
      // 2024-08-03 is a Saturday, matching ar's Intl.Locale week-start.
      const bucket = range(day(2024, 8, 3), day(2024, 8, 9));
      expect(formatBucketLabel(bucket, "ar")).toBe(
        i18nInstance.t("dateAxis.weekOf", {
          lng: "ar",
          date: dayLabel("ar", day(2024, 8, 3)),
        })
      );
    });
  });

  it("renders ja's uncollapsed range form", () => {
    const start = day(2024, 8, 3);
    const end = day(2024, 8, 5);
    const bucket = range(start, end);
    expect(formatBucketLabel(bucket, "ja")).toBe(dayRange("ja", start, end));
    expect(formatBucketLabel(bucket, "ja")).toBe("2024/08/03～2024/08/05");
  });

  it("uses each locale's own range punctuation unmodified", () => {
    const start = day(2024, 8, 3);
    const end = day(2024, 8, 5);
    const bucket = range(start, end);
    expect(formatBucketLabel(bucket, "ar")).toBe(dayRange("ar", start, end));
  });

  it("resolves formatting through the viewer's local timezone (no explicit timeZone forced)", () => {
    const bucket = range(day(2024, 8, 3), day(2024, 8, 3));
    // Local Y/M/D components: a UTC-based formatter would shift near midnight.
    expect(formatBucketLabel(bucket, "en-US")).toBe(
      dayLabel("en-US", bucket.startDay)
    );
  });
});
