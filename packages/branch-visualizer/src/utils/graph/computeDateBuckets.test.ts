// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

/**
 * @vitest-environment jsdom
 */
import { startOfDay } from "date-fns";

import { NODE_DISTANCE } from "./constants";
import { groupNodesByDay } from "./groupNodesByDay";
import { clearLabelWidthCache } from "./measureLabelWidth";
import { walkDays } from "./walkDays";
import { GraphNodeType } from "../../types/types";

import type { IRevisionMetadata } from "../../state/actions/revisionHistory";
import type { TGraphNode } from "../../types/types";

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

// What the axis does on a rebuild, composed here rather than kept as a
// production wrapper: `nextDateAxisPartition` owns the real entry point.
const computeDateBuckets = (
  nodes: Record<string, TGraphNode>,
  scale: number,
  locale: string
) => walkDays(groupNodesByDay(nodes), scale, locale);

const revisionNode = (id: string, x: number, date: Date): TGraphNode =>
  ({
    id,
    type: GraphNodeType.REVISION,
    x,
    y: 0,
    lane: 0,
    branchId: "b1",
    isBranchingPoint: false,
    isMergingPoint: false,
    revision: {
      revision: id,
      parent: ["", ""],
      metadata: { timestamp: date.getTime() } as IRevisionMetadata,
    },
  }) as TGraphNode;

const labelNode = (id: string, x: number, branchCreated?: number): TGraphNode =>
  ({
    id,
    type: GraphNodeType.BRANCH_LABEL,
    x,
    y: 0,
    lane: 1,
    branchId: "b2",
    branchName: "feature",
    branchCreated,
  }) as TGraphNode;

const toRecord = (nodes: TGraphNode[]): Record<string, TGraphNode> =>
  Object.fromEntries(nodes.map((n) => [n.id, n]));

// A busy newest day (5 commits) beside two single-commit quiet days.
const burstyThenQuiet = () =>
  toRecord([
    revisionNode("a1", 0, day(2024, 8, 5)),
    revisionNode("a2", -40, day(2024, 8, 5)),
    revisionNode("a3", -80, day(2024, 8, 5)),
    revisionNode("a4", -120, day(2024, 8, 5)),
    revisionNode("a5", -160, day(2024, 8, 5)),
    revisionNode("b1", -200, day(2024, 8, 4)),
    revisionNode("c1", -240, day(2024, 8, 3)),
  ]);

describe("computeDateBuckets", () => {
  beforeEach(() => {
    clearLabelWidthCache();
    stubTextMetrics();
  });

  it("returns no buckets when there are no revisions", () => {
    expect(computeDateBuckets({}, 1, "en-US")).toEqual([]);
    expect(
      computeDateBuckets(toRecord([labelNode("l1", 0)]), 1, "en-US")
    ).toEqual([]);
  });

  it("yields one bucket flagged both oldest and newest for a lone revision", () => {
    const nodes = toRecord([revisionNode("a1", 0, day(2024, 8, 5))]);
    const buckets = computeDateBuckets(nodes, 1, "en-US");

    expect(buckets).toHaveLength(1);
    expect(buckets[0].isNewest).toBe(true);
    expect(buckets[0].isOldest).toBe(true);
    expect(buckets[0].label).toBe("Aug 5, 2024");
  });

  it("keeps a bursty day's own label while adjacent quiet days merge", () => {
    const buckets = computeDateBuckets(burstyThenQuiet(), 1, "en-US");

    expect(buckets).toHaveLength(2);
    expect(buckets[0].label).toBe("Aug 5, 2024");
    expect(buckets[0].isNewest).toBe(true);
    expect(buckets[0].isOldest).toBe(false);
    expect(buckets[1].startDay).toEqual(day(2024, 8, 3));
    expect(buckets[1].isOldest).toBe(true);
  });

  it("flags the oldest bucket under-width when it runs out of days to absorb", () => {
    const buckets = computeDateBuckets(burstyThenQuiet(), 1, "en-US");

    expect(buckets[0].isUnderWidth).toBe(false);
    expect(buckets[1].isUnderWidth).toBe(true);
  });

  it("emits buckets newest-first with contiguous, non-overlapping boundaries", () => {
    const buckets = computeDateBuckets(burstyThenQuiet(), 1, "en-US");

    expect(buckets[0].endDay.getTime()).toBeGreaterThan(
      buckets[1].endDay.getTime()
    );
    expect(buckets[0].xStartWorld).toBe(buckets[1].xEndWorld);
    for (const bucket of buckets) {
      expect(bucket.xEndWorld).toBeGreaterThan(bucket.xStartWorld);
    }
  });

  it("places interior boundaries at the midpoint of the gap between days", () => {
    const buckets = computeDateBuckets(burstyThenQuiet(), 1, "en-US");

    // Aug 5 spans to x = -160, Aug 4 sits at x = -200.
    expect(buckets[0].xStartWorld).toBe(-180);
  });

  it("assigns a straddling branch label to the bucket of the revision on its right", () => {
    const nodes = burstyThenQuiet();
    const straddling = labelNode("label:b2", -190);
    nodes[straddling.id] = straddling;

    const buckets = computeDateBuckets(nodes, 1, "en-US");

    // The label joins Aug 5, widening it and moving the boundary to -195.
    expect(buckets[0].xStartWorld).toBe(-195);
    expect(buckets[1].xEndWorld).toBe(-195);
  });

  it("assigns no bucket to a label with no revision to its right", () => {
    const withLabel = burstyThenQuiet();
    const newerThanEverything = labelNode("label:b2", 500);
    withLabel[newerThanEverything.id] = newerThanEverything;

    const withoutLabel = computeDateBuckets(burstyThenQuiet(), 1, "en-US");
    const withIt = computeDateBuckets(withLabel, 1, "en-US");

    expect(withIt).toEqual(withoutLabel);
  });

  const withLabel = (label: TGraphNode) => {
    const nodes = burstyThenQuiet();
    nodes[label.id] = label;
    return computeDateBuckets(nodes, 1, "en-US");
  };
  const unlabelled = () => computeDateBuckets(burstyThenQuiet(), 1, "en-US");

  it("puts a label right of every revision in the newest bucket when its branch was created on the newest day", () => {
    const buckets = withLabel(
      labelNode("label:b2", 500, day(2024, 8, 5).getTime() + 3_600_000)
    );

    expect(buckets[0].xEndWorld).toBeGreaterThanOrEqual(500);
    expect(buckets[0].xEndWorld).toBeGreaterThan(unlabelled()[0].xEndWorld);
  });

  it("leaves a label right of every revision outside the strip when its branch was created on the next day", () => {
    expect(
      withLabel(labelNode("label:b2", 500, day(2024, 8, 6).getTime()))
    ).toEqual(unlabelled());
  });

  it("leaves a label right of every revision outside the strip when its branch was created on an earlier day", () => {
    expect(
      withLabel(labelNode("label:b2", 500, day(2024, 8, 4).getTime()))
    ).toEqual(unlabelled());
  });

  it("leaves a label right of every revision outside the strip when its branch has an invalid creation time", () => {
    expect(withLabel(labelNode("label:b2", 500, NaN))).toEqual(unlabelled());
    expect(withLabel(labelNode("label:b2", 500, 0))).toEqual(unlabelled());
  });

  it("ignores the creation day of a label that has a revision to its right", () => {
    const sameDayAsNewest = day(2024, 8, 5).getTime();
    const buckets = withLabel(labelNode("label:b2", -190, sameDayAsNewest));

    expect(buckets[0].xStartWorld).toBe(-195);
    expect(buckets[0].xEndWorld).toBe(unlabelled()[0].xEndWorld);
  });

  it("merges more days at lower scale, where the same span buys fewer pixels", () => {
    const wide = computeDateBuckets(burstyThenQuiet(), 1, "en-US");
    const narrow = computeDateBuckets(burstyThenQuiet(), 0.2, "en-US");

    expect(narrow.length).toBeLessThan(wide.length);
    expect(narrow[0].isNewest).toBe(true);
    expect(narrow[0].isOldest).toBe(true);
  });

  // October's oldest commit is Oct 1, so September's coverage ends on Sep 30.
  // Four commits a month at real NODE_DISTANCE spacing, so a bucket has to
  // cover most of a month before it clears its label.
  const denseMonths = () =>
    toRecord(
      (
        [
          [10, 26],
          [10, 18],
          [10, 9],
          [10, 1],
          [9, 25],
          [9, 17],
          [9, 9],
          [9, 2],
          [8, 24],
          [8, 16],
          [8, 8],
          [8, 1],
        ] as [number, number][]
      ).map(([m, d], i) =>
        revisionNode(`m${m}d${d}`, -i * NODE_DISTANCE, day(2024, m, d))
      )
    );

  it("snaps to a whole calendar month when coverage spans it", () => {
    const buckets = computeDateBuckets(denseMonths(), 1, "en-US");

    expect(buckets.map((b) => b.label)).toEqual([
      "October 2024",
      "September 2024",
      "August 2024",
    ]);
    expect(buckets[1].startDay).toEqual(day(2024, 9, 1));
    expect(buckets[1].endDay).toEqual(day(2024, 9, 30));
  });

  it("declines the snap when absorbing the days costs more than the tolerance", () => {
    // Aug 15-31 spans 17 days so it clears commensurability, and it is neither
    // the newest nor the oldest bucket -- affordability is the only gate left
    // that can stop it reaching Aug 1, and Aug 1-10 is packed with commits that
    // cost real width to cross.
    const nodes = toRecord(
      (
        [
          [9, 20],
          [9, 10],
          [9, 1],
          [8, 31],
          [8, 27],
          [8, 23],
          [8, 19],
          [8, 15],
          [8, 10],
          [8, 9],
          [8, 8],
          [8, 7],
          [8, 6],
          [8, 5],
          [8, 4],
          [8, 3],
          [8, 2],
          [8, 1],
          [7, 20],
          [7, 10],
          [7, 1],
        ] as [number, number][]
      ).map(([m, d], i) =>
        revisionNode(`m${m}d${d}`, -i * NODE_DISTANCE, day(2024, m, d))
      )
    );
    const buckets = computeDateBuckets(nodes, 1, "en-US");

    // Every label still names days. Without the tolerance gate these collapse
    // to "Aug – Sep 2024" and "July 2024".
    const namesDays = (label: string) =>
      /\d{1,2}(?!\d)/.test(label.replace(/\d{4}/g, ""));
    expect(buckets.every((b) => namesDays(b.label))).toBe(true);
    expect(buckets.length).toBeGreaterThan(3);
  });

  it("takes a snap that costs real width but stays within the tolerance", () => {
    // Reaching Sep 1 means crossing the lone Sep 2 commit -- a real cost, not a
    // free run over empty days -- and the bucket is wide enough to afford it.
    const nodes = toRecord(
      (
        [
          [10, 20],
          [10, 10],
          [10, 1],
          [9, 26],
          [9, 22],
          [9, 18],
          [9, 14],
          [9, 10],
          [9, 6],
          [9, 2],
          [8, 20],
          [8, 10],
          [8, 1],
        ] as [number, number][]
      ).map(([m, d], i) =>
        revisionNode(`m${m}d${d}`, -i * NODE_DISTANCE, day(2024, m, d))
      )
    );
    const buckets = computeDateBuckets(nodes, 1, "en-US");

    // Without the allowance these read "Sep 6 – 18" and "Aug 1 – Sep 2".
    expect(buckets[1].startDay).toEqual(day(2024, 9, 1));
    expect(buckets[2].label).toBe("August 2024");
  });

  it("never snaps to a unit whose end is still in the future", () => {
    vi.useFakeTimers();
    vi.setSystemTime(day(2024, 9, 10));
    try {
      const buckets = computeDateBuckets(denseMonths(), 1, "en-US");

      // Coverage reaches Sep 30, but September has not ended on Sep 10.
      expect(buckets[1].label).toBe("Sep 1\u2009\u2013\u200925, 2024");
      expect(buckets[1].label).not.toBe("September 2024");
    } finally {
      vi.useRealTimers();
    }
  });

  it("never lets adjacent buckets claim the same calendar day", () => {
    const buckets = computeDateBuckets(denseMonths(), 1, "en-US");

    for (let i = 0; i < buckets.length - 1; i += 1) {
      const newer = buckets[i];
      const older = buckets[i + 1];
      expect(older.endDay.getTime()).toBeLessThan(newer.startDay.getTime());
    }
  });

  it("lets a lone commit keep its own day when its panel is wide enough", () => {
    // Reserved branch-label slots leave real gaps in X, so a single commit can
    // own a panel far wider than its label. The under-width invariant that
    // matters is asserted by the interior-width sweep below.
    const spacedOut = toRecord([
      revisionNode("a", 0, day(2024, 8, 5)),
      revisionNode("b", -400, day(2024, 8, 4)),
      revisionNode("c", -800, day(2024, 8, 3)),
    ]);
    const buckets = computeDateBuckets(spacedOut, 1, "en-US");

    expect(buckets.map((b) => b.label)).toEqual([
      "Aug 5, 2024",
      "Aug 4, 2024",
      "Aug 3, 2024",
    ]);
  });

  it("gives a near-empty month a range label beside its dense neighbours", () => {
    // September holds one commit; August and October are dense.
    const nearEmptySeptember = toRecord([
      revisionNode("oct20", 0, day(2024, 10, 20)),
      revisionNode("oct10", -60, day(2024, 10, 10)),
      revisionNode("oct1", -200, day(2024, 10, 1)),
      revisionNode("sep12", -260, day(2024, 9, 12)),
      revisionNode("aug28", -320, day(2024, 8, 28)),
      revisionNode("aug20", -380, day(2024, 8, 20)),
      revisionNode("aug10", -440, day(2024, 8, 10)),
      revisionNode("aug1", -500, day(2024, 8, 1)),
    ]);
    const buckets = computeDateBuckets(nearEmptySeptember, 1, "en-US");

    // The lone September commit cannot hold a label, so it merges into August.
    expect(buckets.some((b) => b.label === "Sep 12, 2024")).toBe(false);
    expect(buckets.every((b) => b.label.length > 0)).toBe(true);
  });

  it("leaves a day that earned its own label alone rather than coarsening it", () => {
    // Eight commits on one day: the extent clears "Aug 5, 2024" on its own.
    const denseSingleDay = toRecord(
      Array.from({ length: 8 }, (_, i) =>
        revisionNode(`a${i}`, -i * 40, day(2024, 8, 5))
      )
    );
    const buckets = computeDateBuckets(denseSingleDay, 1, "en-US");

    expect(buckets).toHaveLength(1);
    expect(buckets[0].label).toBe("Aug 5, 2024");
    expect(buckets[0].startDay).toEqual(day(2024, 8, 5));
  });

  it("never lets a short bucket reach a year boundary, however free the gap", () => {
    const buckets = computeDateBuckets(
      toRecord([revisionNode("a", 0, day(2024, 8, 5))]),
      1,
      "en-US"
    );

    expect(buckets[0].label).not.toBe("2024");
    expect(buckets[0].startDay.getFullYear()).toBe(2024);
    expect(buckets[0].startDay.getMonth()).toBe(7);
  });

  it("lets the newest bucket take a calendar label once its unit has ended", () => {
    const october = toRecord([
      revisionNode("oct20", 0, day(2024, 10, 20)),
      revisionNode("oct14", -40, day(2024, 10, 14)),
      revisionNode("oct7", -80, day(2024, 10, 7)),
      revisionNode("oct1", -120, day(2024, 10, 1)),
    ]);

    expect(computeDateBuckets(october, 1, "en-US")[0].label).toBe(
      "October 2024"
    );

    // Mid-October the same data must stay a range: the month is not over.
    vi.useFakeTimers();
    vi.setSystemTime(day(2024, 10, 22));
    try {
      const midMonth = computeDateBuckets(october, 1, "en-US")[0].label;
      expect(midMonth).not.toBe("October 2024");
      expect(midMonth).toContain("Oct");
    } finally {
      vi.useRealTimers();
    }
  });

  it("coarsens label forms as scale drops", () => {
    const nodes: TGraphNode[] = [];
    let x = 0;
    let i = 0;
    for (const [month, dates] of [
      [10, [17, 11, 4]],
      [9, [27, 18, 6]],
      [8, [29, 21, 9]],
      [7, [30, 19, 5]],
      [6, [28, 14, 3]],
      [5, [30, 16, 2]],
    ] as [number, number[]][]) {
      for (const date of dates) {
        i += 1;
        for (let c = 0; c < 3; c += 1) {
          nodes.push(revisionNode(`r${i}_${c}`, x, day(2024, month, date)));
          x -= 40;
        }
      }
    }
    const record = toRecord(nodes);

    const wide = computeDateBuckets(record, 1, "en-US");
    const mid = computeDateBuckets(record, 0.5, "en-US");
    const narrow = computeDateBuckets(record, 0.2, "en-US");

    expect(mid.length).toBeLessThan(wide.length);
    expect(narrow.length).toBeLessThan(mid.length);
    // Whole-month forms at mid zoom, multi-month once narrower.
    expect(mid.some((b) => /^[A-Z][a-z]+ 2024$/.test(b.label))).toBe(true);
    expect(narrow.some((b) => b.label.includes("–"))).toBe(true);
  });

  // The renderer clamps terminals only, so interior panels must clear their label.
  it("never emits an interior bucket under-width at any zoom", () => {
    const nodes: TGraphNode[] = [];
    let x = 0;
    let i = 0;
    for (const [month, dates] of [
      [9, [6, 5, 4]],
      [8, [29, 28, 27]],
      [7, [10, 8, 5]],
      [6, [20, 12, 2]],
    ] as [number, number[]][]) {
      for (const date of dates) {
        i += 1;
        nodes.push(revisionNode(`r${i}`, x, day(2024, month, date)));
        x -= 40;
      }
    }
    const record = toRecord(nodes);

    for (const scale of [1, 0.6, 0.4, 0.2, 0.1]) {
      const buckets = computeDateBuckets(record, scale, "en-US");
      const interior = buckets.filter((b) => !b.isNewest && !b.isOldest);
      for (const bucket of interior) {
        expect(
          bucket.isUnderWidth,
          `interior "${bucket.label}" under-width at scale ${scale}`
        ).toBe(false);
      }
    }
  });

  it("keeps the oldest bucket's start at the oldest loaded revision", () => {
    const buckets = computeDateBuckets(denseMonths(), 1, "en-US");
    const oldest = buckets[buckets.length - 1];

    expect(oldest.isOldest).toBe(true);
    expect(oldest.startDay.getTime()).toBeGreaterThanOrEqual(
      day(2024, 8, 1).getTime()
    );
  });

  // A broken upstream record must not take the graph down with an Intl error.
  it("skips revisions with an unusable timestamp instead of throwing", () => {
    const undated = (id: string, x: number, timestamp: unknown): TGraphNode =>
      ({
        ...revisionNode(id, x, day(2024, 8, 5)),
        revision: {
          revision: id,
          parent: ["", ""],
          metadata: { timestamp } as unknown as IRevisionMetadata,
        },
      }) as TGraphNode;

    for (const bad of [undefined, NaN, 0, null]) {
      // Enough commits on Aug 5 that the day clears its own label unaided.
      const nodes = toRecord(
        Array.from({ length: 5 }, (_, i) =>
          revisionNode(`good${i}`, -i * 40, day(2024, 8, 5))
        )
      );
      const broken = undated("broken", -240, bad);
      nodes[broken.id] = broken;

      expect(() => computeDateBuckets(nodes, 1, "en-US")).not.toThrow();
      const buckets = computeDateBuckets(nodes, 1, "en-US");
      expect(buckets).toHaveLength(1);
      expect(buckets[0].label).toBe("Aug 5, 2024");
    }
  });

  it("returns no buckets when no revision has a usable timestamp", () => {
    const nodes = toRecord([revisionNode("only", 0, day(2024, 8, 5))]);
    nodes.only = {
      ...nodes.only,
      revision: {
        revision: "only",
        parent: ["", ""],
        metadata: { timestamp: undefined } as unknown as IRevisionMetadata,
      },
    } as TGraphNode;

    expect(computeDateBuckets(nodes, 1, "en-US")).toEqual([]);
  });

  // Hand-built fixtures share the walk's assumptions; a sweep does not.
  it("holds its invariants across a sweep of generated layouts", () => {
    let seed = 20240905;
    const next = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed / 0x7fffffff;
    };

    for (let run = 0; run < 200; run += 1) {
      const dayCount = 2 + Math.floor(next() * 40);
      const nodes: TGraphNode[] = [];
      let x = 0;
      let cursor = day(2024, 10, 20);
      let oldestLoadedMs = cursor.getTime();
      for (let d = 0; d < dayCount; d += 1) {
        const commits = 1 + Math.floor(next() * 4);
        for (let c = 0; c < commits; c += 1) {
          nodes.push(revisionNode(`r${d}_${c}`, x, cursor));
          oldestLoadedMs = cursor.getTime();
          x -= 20 + Math.floor(next() * 120);
        }
        cursor = new Date(cursor);
        cursor.setDate(cursor.getDate() - (1 + Math.floor(next() * 25)));
      }
      const record = toRecord(nodes);

      for (const scale of [1, 0.5, 0.2, 0.1]) {
        const buckets = computeDateBuckets(record, scale, "en-US");
        const where = `run ${run}, scale ${scale}`;

        for (const [i, bucket] of buckets.entries()) {
          if (!bucket.isNewest && !bucket.isOldest) {
            expect(
              bucket.isUnderWidth,
              `${where}: interior "${bucket.label}" under-width`
            ).toBe(false);
          }
          expect(bucket.label.length, `${where}: empty label`).toBeGreaterThan(
            0
          );
          expect(
            bucket.xEndWorld,
            `${where}: inverted panel "${bucket.label}"`
          ).toBeGreaterThan(bucket.xStartWorld);
          if (i > 0) {
            expect(
              buckets[i - 1].xStartWorld,
              `${where}: panels not contiguous`
            ).toBe(bucket.xEndWorld);
            expect(
              bucket.endDay.getTime(),
              `${where}: day overlap`
            ).toBeLessThan(buckets[i - 1].startDay.getTime());
          }
        }

        const oldest = buckets[buckets.length - 1];
        expect(
          oldest.startDay.getTime(),
          `${where}: oldest start projected before loaded history`
        ).toBeGreaterThanOrEqual(
          startOfDay(new Date(oldestLoadedMs)).getTime()
        );
      }
    }
  });

  it("is pure: identical input yields identical output", () => {
    const first = computeDateBuckets(burstyThenQuiet(), 1, "en-US");
    const second = computeDateBuckets(burstyThenQuiet(), 1, "en-US");

    expect(second).toEqual(first);
  });
});
