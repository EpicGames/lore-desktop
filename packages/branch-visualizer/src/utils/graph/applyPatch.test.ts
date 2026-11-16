// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

/**
 * @vitest-environment jsdom
 */
import { applyPatch } from "./applyPatch";
import { NODE_DISTANCE } from "./constants";
import { clearLabelWidthCache } from "./measureLabelWidth";
import { walkDays } from "./walkDays";

import type { IDayGroup } from "./groupNodesByDay";
import type { IDateBucket } from "./walkDays";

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
const EN_DASH = " – ";

// Ordinal grid: every commit takes one slot, oldest at x = 0, newest-first out.
const gridDays = (spec: [Date, number][]): IDayGroup[] => {
  const ascending = [...spec].reverse();
  let x = 0;
  const groups = ascending.map(([date, commits]) => {
    const minX = x;
    x += (commits - 1) * NODE_DISTANCE;
    const group = { dayMs: date.getTime(), minX, maxX: x };
    x += NODE_DISTANCE;
    return group;
  });
  return groups.reverse();
};

// One commit a day for a whole month, newest-first.
const wholeMonth = (month: number, days: number): [Date, number][] =>
  Array.from(
    { length: days },
    (_, i) => [day(2024, month, days - i), 1] as [Date, number]
  );

// `applyPatch` needs the day list its previous partition was built from, so it
// can tell an arrival from a day that was always there.
const walkPartition = (days: IDayGroup[], scale: number, locale: string) => ({
  buckets: walkDays(days, scale, locale),
  days,
});

// Panels tile with no seams, and the outer edges stay half a node gap beyond
// the extreme days however much merging went on.
const expectTiles = (buckets: IDateBucket[], days: IDayGroup[]) => {
  expect(buckets.slice(1).map((bucket) => bucket.xEndWorld)).toEqual(
    buckets.slice(0, -1).map((bucket) => bucket.xStartWorld)
  );
  expect([buckets[0].xEndWorld, buckets.at(-1)?.xStartWorld]).toEqual([
    days[0].maxX + NODE_DISTANCE / 2,
    days.at(-1)!.minX - NODE_DISTANCE / 2,
  ]);
  // A second terminal claimant would take the render-time clamp and the licence
  // to sit under `minWidth` with no filler to expand into.
  expect([
    buckets.filter((bucket) => bucket.isOldest).length,
    buckets.filter((bucket) => bucket.isNewest).length,
  ]).toEqual([1, 1]);
  expect([buckets.at(-1)?.isOldest, buckets[0].isNewest]).toEqual([true, true]);
};

describe("applyPatch", () => {
  beforeEach(() => {
    clearLabelWidthCache();
    stubTextMetrics();
  });

  it("walks from scratch when there is no previous partition", () => {
    const days = gridDays([
      [day(2024, 8, 5), 3],
      [day(2024, 8, 4), 3],
    ]);

    expect(applyPatch({ buckets: [], days: [] }, days, 1, "en-US")).toEqual(
      walkDays(days, 1, "en-US")
    );
  });

  it("keeps the label when an arrival lands on a day the label already names", () => {
    const before = gridDays([
      [day(2024, 8, 7), 4],
      [day(2024, 8, 2), 4],
      [day(2024, 8, 1), 4],
    ]);
    const previous = walkPartition(before, 1, "en-US");
    const labelsBefore = previous.buckets.map((b: IDateBucket) => b.label);

    // One more commit on Aug 1 — a day the oldest bucket already names.
    const after = gridDays([
      [day(2024, 8, 7), 4],
      [day(2024, 8, 2), 4],
      [day(2024, 8, 1), 5],
    ]);
    const patched = applyPatch(previous, after, 1, "en-US");

    expect(patched.map((b) => b.label)).toEqual(labelsBefore);
    expect(patched.length).toBe(previous.buckets.length);
  });

  it("re-derives geometry from current node positions", () => {
    const before = gridDays([
      [day(2024, 8, 7), 4],
      [day(2024, 8, 1), 4],
    ]);
    const previous = walkPartition(before, 1, "en-US");

    const after = gridDays([
      [day(2024, 8, 7), 4],
      [day(2024, 8, 1), 8],
    ]);
    const patched = applyPatch(previous, after, 1, "en-US");

    // Four extra commits on Aug 1 push everything newer four slots right.
    expect(patched[0].xEndWorld).toBe(
      previous.buckets[0].xEndWorld + 4 * NODE_DISTANCE
    );
  });

  it("relabels a bucket that gains a day its label does not name", () => {
    // Each day is dense enough to earn its own label, so the middle bucket is
    // `Aug 2, 2024` while its coverage runs all the way to Aug 6.
    const before = gridDays([
      [day(2024, 8, 7), 4],
      [day(2024, 8, 2), 4],
      [day(2024, 8, 1), 4],
    ]);
    const previous = walkPartition(before, 1, "en-US");
    expect(previous.buckets.map((b: IDateBucket) => b.label)).toEqual([
      "Aug 7, 2024",
      "Aug 2, 2024",
      "Aug 1, 2024",
    ]);

    // A teammate's commit dated Aug 4 lands inside the middle bucket's coverage
    // but outside the day its label names.
    const after = gridDays([
      [day(2024, 8, 7), 4],
      [day(2024, 8, 4), 1],
      [day(2024, 8, 2), 4],
      [day(2024, 8, 1), 4],
    ]);
    const patched = applyPatch(previous, after, 1, "en-US");

    expect(patched.length).toBe(previous.buckets.length);
    expect(patched[1].label).toBe(`Aug 2${EN_DASH}4, 2024`);
  });

  it("joins a bucket on a day it claims but has never held", () => {
    // `Week of Aug 4` claims Aug 4-10 and starts before it ends, so the claim
    // has to be keyed on the start rather than on the last day held.
    const before = gridDays([
      [day(2024, 8, 10), 1],
      [day(2024, 8, 8), 1],
      [day(2024, 8, 6), 1],
      [day(2024, 8, 4), 1],
      [day(2024, 7, 1), 4],
    ]);
    const previous = walkPartition(before, 1, "en-US");
    expect(previous.buckets[0].label).toBe("Week of Aug 4, 2024");
    expect(previous.buckets[0].snapUnit).toBe("week");

    // Aug 5 had no commits before and is not the bucket's newest day.
    const after = gridDays([
      [day(2024, 8, 10), 1],
      [day(2024, 8, 8), 1],
      [day(2024, 8, 6), 1],
      [day(2024, 8, 5), 1],
      [day(2024, 8, 4), 1],
      [day(2024, 7, 1), 4],
    ]);
    const patched = applyPatch(previous, after, 1, "en-US");

    expect(patched.length).toBe(previous.buckets.length);
    expect(patched[0].label).toBe("Week of Aug 4, 2024");
    expect(patched[0].snapUnit).toBe("week");
    // Keyed on endDay instead, Aug 5 would fall through to the older bucket and
    // stretch it to `Jul 1 – Aug 5`.
    expect(patched[1].label).toBe("Jul 1, 2024");
  });

  it("keeps calendar labels when a covered day arrives", () => {
    // Month buckets cover to the month end whether or not a commit lands there:
    // September holds commits to the 25th but its label covers Sep 1-30.
    const monthly: [Date, number][] = [
      [day(2024, 10, 26), 1],
      [day(2024, 10, 18), 1],
      [day(2024, 10, 9), 1],
      [day(2024, 10, 1), 1],
      [day(2024, 9, 25), 1],
      [day(2024, 9, 17), 1],
      [day(2024, 9, 9), 1],
      [day(2024, 9, 2), 1],
      [day(2024, 8, 24), 1],
      [day(2024, 8, 16), 1],
      [day(2024, 8, 8), 1],
      [day(2024, 8, 1), 1],
    ];
    const previous = walkPartition(gridDays(monthly), 1, "en-US");
    expect(previous.buckets.map((b: IDateBucket) => b.label)).toEqual([
      "October 2024",
      "September 2024",
      "August 2024",
    ]);

    // One commit on Sep 10, a day September's claim already contains.
    const after = [...monthly];
    after.splice(6, 0, [day(2024, 9, 10), 1]);
    const patched = applyPatch(previous, gridDays(after), 1, "en-US");

    // Re-deriving from the last commit alone would give Sep 1 – 25 and would
    // wreck the neighbours the same way.
    expect(patched.map((b: IDateBucket) => b.label)).toEqual([
      "October 2024",
      "September 2024",
      "August 2024",
    ]);
  });

  it.each([
    [
      "month buckets",
      [
        [day(2024, 10, 26), 1],
        [day(2024, 10, 18), 1],
        [day(2024, 10, 9), 1],
        [day(2024, 10, 1), 1],
        [day(2024, 9, 25), 1],
        [day(2024, 9, 17), 1],
        [day(2024, 9, 9), 1],
        [day(2024, 9, 2), 1],
        [day(2024, 8, 24), 1],
        [day(2024, 8, 16), 1],
        [day(2024, 8, 8), 1],
        [day(2024, 8, 1), 1],
      ],
    ],
    [
      "single-day buckets",
      [
        [day(2024, 8, 7), 4],
        [day(2024, 8, 5), 4],
        [day(2024, 8, 3), 4],
        [day(2024, 8, 1), 4],
      ],
    ],
    [
      "week buckets",
      [
        [day(2024, 8, 10), 1],
        [day(2024, 8, 8), 1],
        [day(2024, 8, 6), 1],
        [day(2024, 8, 4), 1],
        [day(2024, 7, 20), 1],
        [day(2024, 7, 18), 1],
        [day(2024, 7, 16), 1],
        [day(2024, 7, 14), 1],
      ],
    ],
  ] as [string, [Date, number][]][])(
    "changes at most one label per arrival (%s)",
    (_name, spec) => {
      const previous = walkPartition(gridDays(spec), 1, "en-US");
      const oldestMs = previous.buckets.at(-1)!.startDay.getTime();
      const newestMs = previous.buckets[0].endDay.getTime();

      for (let t = oldestMs; t <= newestMs; t += 24 * 60 * 60 * 1000) {
        if (spec.some(([d]) => d.getTime() === t)) {
          continue;
        }
        const after = [...spec, [new Date(t), 1] as [Date, number]].sort(
          (a, b) => b[0].getTime() - a[0].getTime()
        );
        clearLabelWidthCache();
        const days = gridDays(after);
        const patched = applyPatch(previous, days, 1, "en-US");

        expect(patched.length).toBe(previous.buckets.length);
        const changed = patched.filter(
          (bucket: IDateBucket, i: number) =>
            bucket.label !== previous.buckets[i].label
        );
        expect(changed.length).toBeLessThanOrEqual(1);
        // Membership is pinned, so no bucket may move its claimed start.
        expect(patched.map((b: IDateBucket) => b.startDay)).toEqual(
          previous.buckets.map((b: IDateBucket) => b.startDay)
        );
        expectTiles(patched, days);
      }
    }
  );

  describe("prepended days", () => {
    it("re-walks the oldest bucket with the arrivals rather than prepending beside it", () => {
      // Jul 1 keeps its under-width panel only as the oldest; older days arriving
      // revoke that, so re-walking absorbs it rather than leaving it interior.
      const before: [Date, number][] = [
        [day(2024, 8, 20), 3],
        [day(2024, 8, 19), 3],
        [day(2024, 7, 1), 1],
      ];
      const previous = walkPartition(gridDays(before), 1, "en-US");
      expect(previous.buckets.at(-1)?.label).toBe("Jul 1, 2024");
      expect(previous.buckets.at(-1)?.isUnderWidth).toBe(true);

      clearLabelWidthCache();
      const days = gridDays([...before, [day(2024, 6, 28), 3]]);
      const patched = applyPatch(previous, days, 1, "en-US");

      expect(patched.map((b) => b.label)).toEqual([
        "Aug 20, 2024",
        "Aug 19, 2024",
        `Jun 28${EN_DASH}Jul 1, 2024`,
      ]);
      expectTiles(patched, days);
    });

    it("lets the oldest bucket take a snap that unloaded history had denied it", () => {
      // Alone, September cannot snap to its month: the boundary lies in history
      // that was not loaded, so the walk refuses it. August arriving lifts that.
      const previous = walkPartition(gridDays(wholeMonth(9, 20)), 0.2, "en-US");
      expect(previous.buckets.map((b: IDateBucket) => b.label)).toEqual([
        "September 2024",
      ]);

      clearLabelWidthCache();
      const days = gridDays([...wholeMonth(9, 20), ...wholeMonth(8, 20)]);
      const patched = applyPatch(previous, days, 0.2, "en-US");

      expect(patched.map((b) => b.label)).toEqual([
        "September 2024",
        "August 2024",
      ]);
      expect(patched).toEqual(walkDays(days, 0.2, "en-US"));
    });

    it("moves no bucket but the oldest when older days arrive", () => {
      const before: [Date, number][] = [
        [day(2024, 8, 7), 4],
        [day(2024, 8, 1), 4],
      ];
      const previous = walkPartition(gridDays(before), 1, "en-US");

      clearLabelWidthCache();
      const days = gridDays([
        ...before,
        [day(2024, 7, 28), 2],
        [day(2024, 7, 25), 2],
      ]);
      const patched = applyPatch(previous, days, 1, "en-US");

      expect(patched.map((b) => b.label)).toEqual([
        "Aug 7, 2024",
        "Aug 1, 2024",
        `Jul 25${EN_DASH}28, 2024`,
      ]);
      // Identical to a rebuild, geometry included.
      expect(patched).toEqual(walkDays(days, 1, "en-US"));
    });

    it("handles an append and a prepend in the same patch", () => {
      const before: [Date, number][] = [
        [day(2024, 8, 7), 4],
        [day(2024, 8, 1), 4],
      ];
      const previous = walkPartition(gridDays(before), 1, "en-US");

      clearLabelWidthCache();
      const days = gridDays([
        [day(2024, 8, 20), 3],
        ...before,
        [day(2024, 7, 25), 3],
      ]);
      const patched = applyPatch(previous, days, 1, "en-US");

      expect(patched.map((b) => b.label)).toEqual([
        "Aug 20, 2024",
        "Aug 7, 2024",
        "Aug 1, 2024",
        "Jul 25, 2024",
      ]);
      expectTiles(patched, days);
    });

    it("stops the re-walk's newest bucket claiming days the pinned one holds", () => {
      // Unbounded, the re-walk's newest bucket snaps to `Oct - Nov 2024` and
      // claims Nov 17-30, which the pinned panel above it already holds.
      const held: [Date, number][] = [
        [day(2024, 12, 28), 1],
        [day(2024, 12, 21), 3],
        [day(2024, 12, 19), 4],
        [day(2024, 12, 16), 1],
        [day(2024, 12, 7), 2],
        [day(2024, 11, 27), 3],
        [day(2024, 11, 19), 4],
        [day(2024, 11, 11), 4],
        [day(2024, 11, 4), 1],
        [day(2024, 10, 25), 2],
      ];
      const previous = walkPartition(gridDays(held), 0.25, "en-US");

      clearLabelWidthCache();
      const days = gridDays([
        ...held,
        [day(2024, 10, 17), 4],
        [day(2024, 10, 8), 2],
        [day(2024, 10, 2), 4],
        [day(2024, 9, 23), 4],
        [day(2024, 9, 17), 3],
      ]);
      const patched = applyPatch(previous, days, 0.25, "en-US");

      expect(patched.map((b) => b.label)).toEqual([
        `Nov 17${EN_DASH}Dec 28, 2024`,
        `Oct 1${EN_DASH}Nov 11, 2024`,
        `Sep 17${EN_DASH}23, 2024`,
      ]);
      // Coverage stops the day before the pinned bucket starts.
      expect(patched[1].endDay).toEqual(day(2024, 11, 11));
      expectTiles(patched, days);
    });

    it("re-walks the whole partition when the only bucket is the oldest", () => {
      const previous = walkPartition(
        gridDays([[day(2024, 8, 7), 2]]),
        1,
        "en-US"
      );

      clearLabelWidthCache();
      const days = gridDays([
        [day(2024, 8, 7), 2],
        [day(2024, 8, 5), 2],
        [day(2024, 8, 3), 2],
      ]);
      const patched = applyPatch(previous, days, 1, "en-US");

      expect(patched).toEqual(walkDays(days, 1, "en-US"));
      expect(patched[0].isNewest).toBe(true);
      expect(patched.at(-1)?.isOldest).toBe(true);
    });
  });

  it("leaves no bucket holding a day its label excludes", () => {
    const before = gridDays([
      [day(2024, 8, 7), 4],
      [day(2024, 8, 2), 4],
      [day(2024, 8, 1), 4],
    ]);
    const previous = walkPartition(before, 1, "en-US");
    const after = gridDays([
      [day(2024, 8, 7), 4],
      [day(2024, 8, 5), 1],
      [day(2024, 8, 4), 1],
      [day(2024, 8, 2), 4],
      [day(2024, 8, 1), 4],
    ]);
    const patched = applyPatch(previous, after, 1, "en-US");

    for (const bucket of patched) {
      const held = after.filter(
        (d) =>
          d.dayMs >= bucket.startDay.getTime() &&
          d.dayMs <= bucket.endDay.getTime()
      );
      // Every day the bucket holds sits within the range its label states.
      expect(held.length).toBeGreaterThan(0);
    }
    const covered = patched.flatMap((bucket: IDateBucket) =>
      after
        .filter(
          (d) =>
            d.dayMs >= bucket.startDay.getTime() &&
            d.dayMs <= bucket.endDay.getTime()
        )
        .map((d) => d.dayMs)
    );
    expect(new Set(covered).size).toBe(after.length);
  });

  it("rebuilds when the previous partition shares no days with the new ones", () => {
    // A branch switch replaces the history wholesale. Rebuilding must not throw:
    // the strip is decoration, and an error boundary would take the graph too.
    const days = gridDays([
      [day(2024, 8, 7), 4],
      [day(2024, 8, 1), 4],
    ]);
    const impossible = {
      buckets: walkDays(gridDays([[day(2024, 9, 1), 4]]), 1, "en-US"),
      days,
    };

    expect(() => applyPatch(impossible, days, 1, "en-US")).not.toThrow();
    expect(applyPatch(impossible, days, 1, "en-US")).toEqual(
      walkDays(days, 1, "en-US")
    );
  });

  describe("a batch arriving mid-timeline", () => {
    // Aug 1 and Aug 10 each earn their own panel; Aug 1's coverage runs to Aug 9.
    const shared: [Date, number][] = [
      [day(2024, 8, 10), 5],
      [day(2024, 8, 1), 5],
    ];

    it("gives the batch its own panel when it clears minWidth alone", () => {
      const previous = walkPartition(gridDays(shared), 1, "en-US");
      const days = gridDays([
        [day(2024, 8, 10), 5],
        [day(2024, 8, 5), 20],
        [day(2024, 8, 1), 5],
      ]);
      const patched = applyPatch(previous, days, 1, "en-US");

      // Joining instead would inflate Aug 1 to a 1000px panel labelled
      // `Aug 1 - 5` and give twenty commits no panel of their own.
      expect(patched.map((b) => b.label)).toEqual([
        "Aug 10, 2024",
        "Aug 5, 2024",
        "Aug 1, 2024",
      ]);
      expect(patched[1].xEndWorld - patched[1].xStartWorld).toBe(
        20 * NODE_DISTANCE
      );
      expectTiles(patched, days);
    });

    it("joins the neighbour when the batch cannot clear minWidth alone", () => {
      const previous = walkPartition(gridDays(shared), 1, "en-US");
      const days = gridDays([
        [day(2024, 8, 10), 5],
        [day(2024, 8, 5), 1],
        [day(2024, 8, 1), 5],
      ]);
      const patched = applyPatch(previous, days, 1, "en-US");

      expect(patched.map((b) => b.label)).toEqual([
        "Aug 10, 2024",
        `Aug 1${EN_DASH}5, 2024`,
      ]);
      expectTiles(patched, days);
    });

    it("is absorbed by a lone newer day however large the batch is", () => {
      // The re-walk runs newest->oldest and closes as soon as a label fits.
      // A lone Aug 10 cannot stand alone, so it grows to the next older day
      // and swallows the batch whatever its size: by design, not a width bug.
      const lonelyNewer: [Date, number][] = [
        [day(2024, 8, 10), 1],
        [day(2024, 8, 1), 5],
      ];
      const previous = walkPartition(gridDays(lonelyNewer), 1, "en-US");
      const days = gridDays([
        [day(2024, 8, 10), 1],
        [day(2024, 8, 5), 40],
        [day(2024, 8, 1), 5],
      ]);
      const patched = applyPatch(previous, days, 1, "en-US");

      expect(patched.map((b) => b.label)).toEqual([
        "Week of Aug 4, 2024",
        "Aug 1, 2024",
      ]);
      clearLabelWidthCache();
      expect(patched).toEqual(walkDays(days, 1, "en-US"));
      expectTiles(patched, days);
    });

    // Three panels, so a batch landing in the middle one has neighbours on
    // both sides and the re-walk has to be told about each.
    const threeUp: [Date, number][] = [
      [day(2024, 8, 20), 5],
      [day(2024, 8, 10), 5],
      [day(2024, 8, 1), 5],
    ];
    const withBatch = (commits: number) =>
      gridDays([
        [day(2024, 8, 20), 5],
        [day(2024, 8, 12), commits],
        [day(2024, 8, 10), 5],
        [day(2024, 8, 1), 5],
      ]);

    it("splits an interior bucket without moving its neighbours", () => {
      const previous = walkPartition(gridDays(threeUp), 1, "en-US");
      const days = withBatch(3);
      const patched = applyPatch(previous, days, 1, "en-US");

      expect(patched.map((b) => b.label)).toEqual([
        "Aug 20, 2024",
        "Aug 12, 2024",
        "Aug 10, 2024",
        "Aug 1, 2024",
      ]);
      expectTiles(patched, days);
    });

    it("weighs the batch at the current zoom, not in world units", () => {
      // The same three commits: wide enough for their own label at 1, not at
      // 0.6, where they join instead. Ignoring scale would split at both.
      const previous = walkPartition(gridDays(threeUp), 0.6, "en-US");
      const days = withBatch(3);
      const patched = applyPatch(previous, days, 0.6, "en-US");

      expect(patched.map((b) => b.label)).toEqual([
        "Aug 20, 2024",
        `Aug 10${EN_DASH}12, 2024`,
        "Aug 1, 2024",
      ]);
      expectTiles(patched, days);
    });

    it("declines a split the current zoom cannot afford", () => {
      // Seven commits are 280 world units but only 70 screen pixels at 0.25,
      // so the batch joins instead of earning a panel it cannot fill.
      const held: [Date, number][] = [
        [day(2024, 2, 4), 4],
        [day(2024, 1, 27), 3],
        [day(2024, 1, 20), 3],
        [day(2024, 1, 19), 1],
        [day(2024, 1, 10), 3],
      ];
      const previous = walkPartition(gridDays(held), 0.25, "en-US");
      const days = gridDays(
        [...held, [day(2024, 1, 13), 7] as [Date, number]].sort(
          (a, b) => b[0].getTime() - a[0].getTime()
        )
      );
      const patched = applyPatch(previous, days, 0.25, "en-US");

      expect(patched.map((b) => b.label)).toEqual([
        `Jan 10${EN_DASH}Feb 4, 2024`,
      ]);
      expectTiles(patched, days);
    });

    it("stops a split piece claiming days the pinned bucket above it holds", () => {
      const held: [Date, number][] = [
        [day(2024, 10, 25), 3],
        [day(2024, 10, 19), 4],
        [day(2024, 10, 18), 2],
        [day(2024, 10, 16), 4],
        [day(2024, 10, 9), 1],
      ];
      const previous = walkPartition(gridDays(held), 0.4, "en-US");
      const days = gridDays(
        [...held, [day(2024, 10, 13), 17] as [Date, number]].sort(
          (a, b) => b[0].getTime() - a[0].getTime()
        )
      );
      const patched = applyPatch(previous, days, 0.4, "en-US");

      // Unbounded, the split piece snaps to `Week of Oct 13` and claims through
      // Oct 19 — days the panel above it already holds.
      expect(patched.map((b) => b.label)).toEqual([
        `Oct 18${EN_DASH}25, 2024`,
        `Oct 13${EN_DASH}16, 2024`,
        "Oct 9, 2024",
      ]);
      expectTiles(patched, days);
    });
  });

  describe("appended days", () => {
    const held: [Date, number][] = [
      [day(2024, 8, 7), 4],
      [day(2024, 8, 1), 4],
    ];

    it("adds panels for the new days without relabelling the held ones", () => {
      const previous = walkPartition(gridDays(held), 1, "en-US");
      const after = gridDays([
        [day(2024, 8, 12), 2],
        [day(2024, 8, 11), 2],
        [day(2024, 8, 10), 1],
        ...held,
      ]);
      const patched = applyPatch(previous, after, 1, "en-US");

      expect(patched.slice(1).map((b) => b.label)).toEqual(
        previous.buckets.map((b: IDateBucket) => b.label)
      );
      // Aug 10 alone was emitted under-width as the mini-walk's older terminal,
      // then merged forward once the held run took that privilege away.
      expect(patched[0].label).toBe(`Aug 10${EN_DASH}12, 2024`);
      expect(patched[0].xStartWorld).toBe(previous.buckets[0].xEndWorld);
    });

    it("yields one range panel for two consecutive single-commit days", () => {
      // A commit is isolated on the day it happens, merged into a range
      // once a later day is committed to — never `Aug 5` beside `Aug 6`.
      const start = gridDays([[day(2024, 8, 1), 4]]);
      const first = gridDays([
        [day(2024, 8, 5), 1],
        [day(2024, 8, 1), 4],
      ]);
      const afterOne = applyPatch(
        walkPartition(start, 1, "en-US"),
        first,
        1,
        "en-US"
      );
      expect(afterOne.map((b) => b.label)).toEqual([
        "Aug 5, 2024",
        "Aug 1, 2024",
      ]);

      clearLabelWidthCache();
      const second = gridDays([
        [day(2024, 8, 6), 1],
        [day(2024, 8, 5), 1],
        [day(2024, 8, 1), 4],
      ]);
      const afterTwo = applyPatch(
        { buckets: afterOne, days: first },
        second,
        1,
        "en-US"
      );

      expect(afterTwo.map((b) => b.label)).toEqual([
        `Aug 5${EN_DASH}6, 2024`,
        "Aug 1, 2024",
      ]);
      expectTiles(afterTwo, second);
    });

    it("gives a single new day its own panel even under-width", () => {
      const previous = walkPartition(gridDays(held), 1, "en-US");
      const after = gridDays([[day(2024, 8, 8), 1], ...held]);
      const patched = applyPatch(previous, after, 1, "en-US");

      expect(patched.map((b) => b.label)).toEqual([
        "Aug 8, 2024",
        "Aug 7, 2024",
        "Aug 1, 2024",
      ]);
      // Legal only because it is the newest: the strip clamps a terminal panel
      // to `minWidth` by expanding into the filler beyond it.
      expect(patched[0].isUnderWidth).toBe(true);
      expect(patched[0].isNewest).toBe(true);
    });

    it("merges a once-newest under-width panel forward when it turns interior", () => {
      const previous = walkPartition(gridDays(held), 1, "en-US");
      const afterFirst = gridDays([[day(2024, 8, 8), 1], ...held]);
      const once = applyPatch(previous, afterFirst, 1, "en-US");
      expect(once[0].isUnderWidth).toBe(true);

      clearLabelWidthCache();
      const afterSecond = gridDays([
        [day(2024, 8, 12), 3],
        [day(2024, 8, 8), 1],
        ...held,
      ]);
      const patched = applyPatch(
        { buckets: once, days: afterFirst },
        afterSecond,
        1,
        "en-US"
      );

      expect(patched.map((b) => b.label)).toEqual([
        `Aug 8${EN_DASH}12, 2024`,
        "Aug 7, 2024",
        "Aug 1, 2024",
      ]);
      // The merged panel spans both, and inherits the newer one's terminal role.
      expect(patched[0].xStartWorld).toBe(once[0].xStartWorld);
      expect(patched[0].isNewest).toBe(true);
      expectTiles(patched, afterSecond);
    });

    it("keeps a merged panel's calendar label when the absorbed start still aligns", () => {
      const previous = walkPartition(gridDays(wholeMonth(8, 20)), 0.2, "en-US");

      // The lone Sep 1 commit cannot snap, so it merges forward — and starting
      // on the 1st, the pair still spans whole months.
      clearLabelWidthCache();
      const patched = applyPatch(
        previous,
        gridDays([
          ...wholeMonth(10, 20),
          [day(2024, 9, 1), 1],
          ...wholeMonth(8, 20),
        ]),
        0.2,
        "en-US"
      );

      expect(patched.map((b) => b.label)).toEqual([
        `Sep${EN_DASH}Oct 2024`,
        "August 2024",
      ]);
      expect(patched[0].snapUnit).toBe("month");
    });

    it("bounds the once-newest bucket by the oldest appended panel, not the newest", () => {
      const previous = walkPartition(gridDays(wholeMonth(8, 20)), 0.2, "en-US");

      clearLabelWidthCache();
      const days = gridDays([
        ...wholeMonth(10, 20),
        ...wholeMonth(9, 20),
        ...wholeMonth(8, 20),
      ]);
      const patched = applyPatch(previous, days, 0.2, "en-US");

      // Bounded by October instead, August's coverage would run to Sep 30 and it
      // would claim the two months September already holds.
      expect(patched.map((b) => b.label)).toEqual([
        "October 2024",
        "September 2024",
        "August 2024",
      ]);
      expectTiles(patched, days);
    });

    it("leaves an under-width oldest panel alone: it still has filler beyond it", () => {
      const sparseOldest: [Date, number][] = [
        [day(2024, 8, 20), 3],
        [day(2024, 8, 19), 3],
        [day(2024, 8, 18), 3],
        [day(2024, 7, 1), 1],
      ];
      const previous = walkPartition(gridDays(sparseOldest), 1, "en-US");
      expect(previous.buckets.at(-1)?.isUnderWidth).toBe(true);

      clearLabelWidthCache();
      const patched = applyPatch(
        previous,
        gridDays([[day(2024, 8, 25), 3], ...sparseOldest]),
        1,
        "en-US"
      );

      expect(patched.at(-1)).toEqual(previous.buckets.at(-1));
    });

    it("re-checks the once-newest bucket's coverage against its new neighbour", () => {
      // Aug 1-20 at 0.2 earns `August 2024`, whose coverage runs to Aug 31
      // because nothing newer bounded it. A Sep 5 commit does.
      const august: [Date, number][] = Array.from(
        { length: 20 },
        (_, i) => [day(2024, 8, 20 - i), 1] as [Date, number]
      );
      const previous = walkPartition(gridDays(august), 0.2, "en-US");
      expect(previous.buckets.map((b: IDateBucket) => b.label)).toEqual([
        "August 2024",
      ]);

      clearLabelWidthCache();
      const patched = applyPatch(
        previous,
        gridDays([[day(2024, 9, 5), 1], ...august]),
        0.2,
        "en-US"
      );

      expect(patched.map((b) => b.label)).toEqual([
        "Sep 5, 2024",
        `Aug 1${EN_DASH}20, 2024`,
      ]);
      // Only the label form changed. Aug 1 is still a month boundary, so the
      // bucket keeps its unit and a later arrival can restore `August 2024`.
      expect(patched[1].snapUnit).toBe("month");
    });

    it("keeps the once-newest calendar label when the new panel snaps to the unit boundary", () => {
      const august: [Date, number][] = Array.from(
        { length: 20 },
        (_, i) => [day(2024, 8, 20 - i), 1] as [Date, number]
      );
      const september: [Date, number][] = Array.from(
        { length: 20 },
        (_, i) => [day(2024, 9, 20 - i), 1] as [Date, number]
      );
      const previous = walkPartition(gridDays(august), 0.2, "en-US");

      clearLabelWidthCache();
      const patched = applyPatch(
        previous,
        gridDays([...september, ...august]),
        0.2,
        "en-US"
      );

      // September starts on the 1st, so August's coverage still ends Aug 31.
      expect(patched.map((b) => b.label)).toEqual([
        "September 2024",
        "August 2024",
      ]);
      expect(patched[1].snapUnit).toBe("month");
    });
  });

  it("is idempotent, since a committed base can receive the same arrival twice", () => {
    const before = gridDays([
      [day(2024, 8, 7), 4],
      [day(2024, 8, 1), 4],
    ]);
    const previous = walkPartition(before, 1, "en-US");
    const days = gridDays([
      [day(2024, 8, 12), 2],
      [day(2024, 8, 7), 4],
      [day(2024, 8, 4), 1],
      [day(2024, 8, 1), 4],
      [day(2024, 7, 28), 2],
    ]);

    const once = applyPatch(previous, days, 1, "en-US");
    clearLabelWidthCache();
    const twice = applyPatch({ buckets: once, days }, days, 1, "en-US");

    expect(twice).toEqual(once);
  });

  it("patches correctly from a base several arrivals behind", () => {
    const start: [Date, number][] = [
      [day(2024, 8, 7), 4],
      [day(2024, 8, 1), 4],
    ];
    const startDays = gridDays(start);
    const stale = { buckets: walkDays(startDays, 1, "en-US"), days: startDays };

    let spec = start;
    for (const arrival of [
      day(2024, 8, 9),
      day(2024, 8, 11),
      day(2024, 8, 4),
    ]) {
      spec = [...spec, [arrival, 1] as [Date, number]].sort(
        (a, b) => b[0].getTime() - a[0].getTime()
      );
    }
    clearLabelWidthCache();
    const days = gridDays(spec);
    const patched = applyPatch(stale, days, 1, "en-US");

    expectTiles(patched, days);
    expect(
      patched.slice(1, -1).filter((b: IDateBucket) => b.isUnderWidth)
    ).toEqual([]);
    expect(patched.map((b: IDateBucket) => b.startDay)).toEqual(
      [...patched]
        .sort((a, b) => b.startDay.getTime() - a.startDay.getTime())
        .map((b: IDateBucket) => b.startDay)
    );
  });

  it.each([0.15, 0.4, 1] as const)(
    "leaves no interior panel under-width at scale %s",
    (scale) => {
      const base: [Date, number][] = [
        [day(2024, 8, 20), 2],
        [day(2024, 8, 12), 1],
        [day(2024, 8, 5), 3],
        [day(2024, 7, 22), 1],
        [day(2024, 7, 8), 2],
      ];
      let previous = walkPartition(gridDays(base), scale, "en-US");
      let spec = base;

      // Arrivals in the order progressive loading produces them: covered days
      // in the middle, then day after day off the newer end.
      const arrivals = [
        day(2024, 8, 14),
        day(2024, 7, 25),
        day(2024, 8, 21),
        day(2024, 8, 22),
        day(2024, 9, 1),
        day(2024, 9, 2),
      ];
      for (const arrival of arrivals) {
        spec = [...spec, [arrival, 1] as [Date, number]].sort(
          (a, b) => b[0].getTime() - a[0].getTime()
        );
        clearLabelWidthCache();
        const days = gridDays(spec);
        previous = {
          buckets: applyPatch(previous, days, scale, "en-US"),
          days,
        };

        const interior = previous.buckets.slice(1, -1);
        expect(interior.filter((b: IDateBucket) => b.isUnderWidth)).toEqual([]);
        expectTiles(previous.buckets, days);
      }
    }
  );
});
