// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { addDays } from "date-fns";

import { DATE_AXIS_LABEL_FONT, DATE_AXIS_LABEL_PADDING_PX } from "./constants";
import { newerEdgeOf, olderEdgeOf } from "./dayBoundaries";
import { formatBucketLabel, getWeekStartDay } from "./formatBucketLabel";
import { measureLabelWidth } from "./measureLabelWidth";
import { spansWholeUnits, unitEnd, walkDays } from "./walkDays";

import type { IDayGroup } from "./groupNodesByDay";
import type { IDateBucket, TSnapUnit } from "./walkDays";
import type { Day } from "date-fns";

interface IBucketDraft {
  startDay: Date;
  endDay: Date;
  xStartWorld: number;
  xEndWorld: number;
  isOldest: boolean;
  isNewest: boolean;
  snapUnit: TSnapUnit | null;
}

const bucketFrom = (
  draft: IBucketDraft,
  scale: number,
  locale: string
): IDateBucket => {
  const label = formatBucketLabel(
    { startDay: draft.startDay, endDay: draft.endDay },
    locale
  );
  return {
    ...draft,
    label,
    isUnderWidth:
      (draft.xEndWorld - draft.xStartWorld) * scale <
      measureLabelWidth(label, DATE_AXIS_LABEL_FONT) +
        DATE_AXIS_LABEL_PADDING_PX,
  };
};

const assignDaysToBuckets = (
  previous: IDateBucket[],
  days: IDayGroup[],
  firstHeldIndex: number,
  lastHeldIndex: number
): Map<number, number[]> | null => {
  const byBucket = new Map<number, number[]>();
  let bucketIndex = 0;
  for (
    let dayIndex = firstHeldIndex;
    dayIndex <= lastHeldIndex;
    dayIndex += 1
  ) {
    const group = days[dayIndex];
    while (
      bucketIndex < previous.length &&
      group.dayMs < previous[bucketIndex].startDay.getTime()
    ) {
      bucketIndex += 1;
    }
    if (bucketIndex >= previous.length) {
      return null;
    }
    const indices = byBucket.get(bucketIndex);
    if (indices) {
      indices.push(dayIndex);
    } else {
      byBucket.set(bucketIndex, [dayIndex]);
    }
  }
  return byBucket;
};

const newestCommitUpTo = (days: IDayGroup[], coverageEnd: Date): Date => {
  const group = days.find((day) => day.dayMs <= coverageEnd.getTime());
  return new Date(group?.dayMs ?? coverageEnd.getTime());
};

const mergeForward = (
  older: IDateBucket,
  newer: IDateBucket,
  days: IDayGroup[],
  weekStartsOn: Day,
  scale: number,
  locale: string
): IDateBucket => {
  const coverageEnd = newer.endDay;
  const keepsCalendarLabel =
    newer.snapUnit !== null &&
    spansWholeUnits(older.startDay, coverageEnd, newer.snapUnit, weekStartsOn);
  return bucketFrom(
    {
      startDay: older.startDay,
      endDay: keepsCalendarLabel
        ? coverageEnd
        : newestCommitUpTo(days, coverageEnd),
      xStartWorld: older.xStartWorld,
      xEndWorld: newer.xEndWorld,
      isOldest: older.isOldest,
      isNewest: newer.isNewest,
      snapUnit: keepsCalendarLabel ? newer.snapUnit : older.snapUnit,
    },
    scale,
    locale
  );
};

const repairUnderWidth = (
  buckets: IDateBucket[],
  days: IDayGroup[],
  weekStartsOn: Day,
  scale: number,
  locale: string
) => {
  for (let i = buckets.length - 2; i >= 1; i -= 1) {
    if (!buckets[i].isUnderWidth) {
      continue;
    }
    buckets.splice(
      i - 1,
      2,
      mergeForward(
        buckets[i],
        buckets[i - 1],
        days,
        weekStartsOn,
        scale,
        locale
      )
    );
  }
};

const arrivedRuns = (
  dayIndices: number[],
  days: IDayGroup[],
  heldBefore: Set<number>
): [number, number][] => {
  const runs: [number, number][] = [];
  let start: number | null = null;
  for (const index of dayIndices) {
    if (heldBefore.has(days[index].dayMs)) {
      if (start !== null) {
        runs.push([start, index - 1]);
        start = null;
      }
      continue;
    }
    if (start === null) {
      start = index;
    }
  }
  if (start !== null) {
    runs.push([start, dayIndices[dayIndices.length - 1]]);
  }
  return runs;
};

const splitsOutOwnBucket = (
  days: IDayGroup[],
  dayIndices: number[],
  heldBefore: Set<number>,
  scale: number,
  locale: string
): boolean => {
  return arrivedRuns(dayIndices, days, heldBefore).some(([newest, oldest]) => {
    const label = formatBucketLabel(
      {
        startDay: new Date(days[oldest].dayMs),
        endDay: new Date(days[newest].dayMs),
      },
      locale
    );
    const width = newerEdgeOf(days, newest) - olderEdgeOf(days, oldest);
    return (
      width * scale >=
      measureLabelWidth(label, DATE_AXIS_LABEL_FONT) +
        DATE_AXIS_LABEL_PADDING_PX
    );
  });
};

export interface IPreviousPartition {
  buckets: IDateBucket[];
  days: IDayGroup[];
}

export const applyPatch = (
  { buckets: previous, days: previousDays }: IPreviousPartition,
  days: IDayGroup[],
  scale: number,
  locale: string
): IDateBucket[] => {
  if (previous.length === 0 || days.length === 0) {
    return walkDays(days, scale, locale);
  }

  const newestHeldMs = previous[0].endDay.getTime();
  const oldestClaimMs = previous[previous.length - 1].startDay.getTime();

  let firstHeldIndex = 0;
  while (
    firstHeldIndex < days.length &&
    days[firstHeldIndex].dayMs > newestHeldMs
  ) {
    firstHeldIndex += 1;
  }
  let lastHeldIndex = days.length - 1;
  while (lastHeldIndex >= 0 && days[lastHeldIndex].dayMs < oldestClaimMs) {
    lastHeldIndex -= 1;
  }
  if (firstHeldIndex > lastHeldIndex) {
    return walkDays(days, scale, locale);
  }

  const weekStartsOn = getWeekStartDay(locale) as Day;

  const appended =
    firstHeldIndex > 0
      ? walkDays(days.slice(0, firstHeldIndex), scale, locale, {
          olderEdgeWorld: olderEdgeOf(days, firstHeldIndex - 1),
        })
      : [];

  const dayIndicesByBucket = assignDaysToBuckets(
    previous,
    days,
    firstHeldIndex,
    lastHeldIndex
  );
  if (!dayIndicesByBucket) {
    return walkDays(days, scale, locale);
  }

  const oldestBucketIndex = previous.length - 1;
  const reWalks = lastHeldIndex < days.length - 1;
  const reWalkStart = reWalks
    ? (dayIndicesByBucket.get(oldestBucketIndex)?.at(0) ?? firstHeldIndex)
    : days.length;

  const heldBefore = new Set(previousDays.map((group) => group.dayMs));
  const patched: IDateBucket[] = [...appended];
  previous.forEach((bucket, bucketIndex) => {
    if (reWalks && bucketIndex === oldestBucketIndex) {
      return;
    }
    const dayIndices = dayIndicesByBucket.get(bucketIndex);
    if (!dayIndices) {
      return;
    }
    const newestDayIndex = dayIndices[0];
    const oldestDayIndex = dayIndices[dayIndices.length - 1];

    if (splitsOutOwnBucket(days, dayIndices, heldBefore, scale, locale)) {
      patched.push(
        ...walkDays(
          days.slice(newestDayIndex, oldestDayIndex + 1),
          scale,
          locale,
          {
            newerEdgeWorld:
              newestDayIndex > 0
                ? newerEdgeOf(days, newestDayIndex)
                : undefined,
            newerCoverageStart: patched.at(-1)?.startDay,
            olderEdgeWorld:
              oldestDayIndex < days.length - 1
                ? olderEdgeOf(days, oldestDayIndex)
                : undefined,
          }
        )
      );
      return;
    }

    const commitEnd = new Date(days[newestDayIndex].dayMs);
    const coverageStart = bucket.startDay;

    const newerCoverageStart = patched.at(-1)?.startDay;
    const coverageEnd = newerCoverageStart
      ? addDays(newerCoverageStart, -1)
      : bucket.snapUnit === null
        ? commitEnd
        : unitEnd(bucket.snapUnit, commitEnd, weekStartsOn);
    const keepsCalendarLabel =
      bucket.snapUnit !== null &&
      spansWholeUnits(
        coverageStart,
        coverageEnd,
        bucket.snapUnit,
        weekStartsOn
      );

    patched.push(
      bucketFrom(
        {
          startDay: coverageStart,
          endDay: keepsCalendarLabel ? coverageEnd : commitEnd,
          xStartWorld: olderEdgeOf(days, oldestDayIndex),
          xEndWorld: newerEdgeOf(days, newestDayIndex),
          isOldest: oldestDayIndex === days.length - 1,
          isNewest: newestDayIndex === 0,
          snapUnit: bucket.snapUnit,
        },
        scale,
        locale
      )
    );
  });

  if (reWalks) {
    patched.push(
      ...walkDays(days.slice(reWalkStart), scale, locale, {
        newerEdgeWorld:
          reWalkStart > 0 ? newerEdgeOf(days, reWalkStart) : undefined,
        newerCoverageStart: patched.at(-1)?.startDay,
      })
    );
  }

  repairUnderWidth(patched, days, weekStartsOn, scale, locale);

  return patched;
};
