// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

/**
 * @vitest-environment jsdom
 */
import { NODE_DISTANCE } from "./constants";
import { clearLabelWidthCache } from "./measureLabelWidth";
import { walkDays } from "./walkDays";

import type { IDayGroup } from "./groupNodesByDay";

// jsdom has no 2D context, so the real measurer returns 0 and everything fits.
const PX_PER_CHAR = 7;

const stubTextMetrics = () => {
  const ctx = {
    font: "",
    measureText: (text: string) => ({ width: text.length * PX_PER_CHAR }),
  } as unknown as CanvasRenderingContext2D;
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx);
};

const day = (y: number, m: number, d: number) => new Date(y, m - 1, d);

// Newest-first, one commit per day at real spacing, oldest at x = 0.
const daysDescending = (dates: Date[]): IDayGroup[] =>
  dates.map((date, i) => {
    const x = (dates.length - 1 - i) * NODE_DISTANCE;
    return { dayMs: date.getTime(), minX: x, maxX: x };
  });

describe("walkDays", () => {
  beforeEach(() => {
    clearLabelWidthCache();
    stubTextMetrics();
  });

  it("returns nothing for no days", () => {
    expect(walkDays([], 1, "en-US")).toEqual([]);
  });

  describe("without a context it walks a whole partition", () => {
    const days = daysDescending([
      day(2024, 8, 12),
      day(2024, 8, 11),
      day(2024, 8, 10),
    ]);

    it("marks both terminals", () => {
      const buckets = walkDays(days, 1, "en-US");

      expect(buckets[0].isNewest).toBe(true);
      expect(buckets[buckets.length - 1].isOldest).toBe(true);
    });

    it("puts its outer edges half a node gap beyond the extreme days", () => {
      const buckets = walkDays(days, 1, "en-US");

      expect(buckets[0].xEndWorld).toBe(2 * NODE_DISTANCE + NODE_DISTANCE / 2);
      expect(buckets[buckets.length - 1].xStartWorld).toBe(-NODE_DISTANCE / 2);
    });
  });

  describe("given a newer neighbour", () => {
    const days = daysDescending([day(2024, 8, 12), day(2024, 8, 11)]);

    it("does not claim to be the newest bucket", () => {
      const buckets = walkDays(days, 1, "en-US", { newerEdgeWorld: 999 });

      expect(buckets[0].isNewest).toBe(false);
      expect(buckets[buckets.length - 1].isOldest).toBe(true);
    });

    it("takes its newer edge from the caller rather than inventing a filler", () => {
      const buckets = walkDays(days, 1, "en-US", { newerEdgeWorld: 999 });

      expect(buckets[0].xEndWorld).toBe(999);
    });

    it("ends its coverage the day before the newer neighbour starts", () => {
      // Aug 1-20, one commit a day. Alone, the newest bucket's coverage runs to
      // the end of August and earns a whole-month label; told that a neighbour
      // starts on Aug 21, coverage stops at Aug 20 and it cannot.
      const august = daysDescending(
        Array.from({ length: 20 }, (_, i) => day(2024, 8, 20 - i))
      );
      // Held equal to the edge the walk would derive, so coverage is the only
      // difference between the two runs.
      const newerEdgeWorld = 19 * NODE_DISTANCE + NODE_DISTANCE / 2;

      clearLabelWidthCache();
      const alone = walkDays(august, 0.2, "en-US");
      clearLabelWidthCache();
      const bounded = walkDays(august, 0.2, "en-US", {
        newerEdgeWorld,
        newerCoverageStart: day(2024, 8, 21),
      });

      expect(alone.map((b) => b.label)).toEqual(["August 2024"]);
      expect(bounded.map((b) => b.label)).toEqual([
        "Aug 1\u2009\u2013\u200920, 2024",
      ]);
    });
  });

  describe("given an older neighbour", () => {
    const days = daysDescending([day(2024, 8, 12), day(2024, 8, 11)]);

    it("does not claim to be the oldest bucket", () => {
      const buckets = walkDays(days, 1, "en-US", { olderEdgeWorld: -999 });

      expect(buckets[buckets.length - 1].isOldest).toBe(false);
      expect(buckets[0].isNewest).toBe(true);
    });

    it("takes its older edge from the caller rather than inventing a filler", () => {
      const buckets = walkDays(days, 1, "en-US", { olderEdgeWorld: -999 });

      expect(buckets[buckets.length - 1].xStartWorld).toBe(-999);
    });
  });

  it("never snaps past the oldest day it was given", () => {
    // A lone Aug 8 commit could reach the Sunday Aug 4 week boundary for free,
    // but those days belong to whatever lies beyond this walk.
    const days = daysDescending([day(2024, 8, 8)]);
    const buckets = walkDays(days, 1, "en-US", { olderEdgeWorld: -999 });

    expect(buckets[0].startDay).toEqual(day(2024, 8, 8));
  });
});
