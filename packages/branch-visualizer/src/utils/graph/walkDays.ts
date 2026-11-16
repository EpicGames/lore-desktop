// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  addDays,
  differenceInCalendarDays,
  endOfMonth,
  endOfWeek,
  endOfYear,
  isAfter,
  isSameDay,
  startOfDay,
  startOfMonth,
  startOfWeek,
  startOfYear,
} from "date-fns";

import {
  DATE_AXIS_LABEL_FONT,
  DATE_AXIS_LABEL_PADDING_PX,
  DATE_AXIS_SNAP_TOLERANCE,
} from "./constants";
import { newerEdgeOf, olderEdgeOf } from "./dayBoundaries";
import { formatBucketLabel, getWeekStartDay } from "./formatBucketLabel";
import { measureLabelWidth } from "./measureLabelWidth";

import type { IDayGroup } from "./groupNodesByDay";
import type { Day } from "date-fns";

export interface IDateBucket {
  startDay: Date;
  endDay: Date;
  xStartWorld: number;
  xEndWorld: number;
  label: string;
  isOldest: boolean;
  isNewest: boolean;
  isUnderWidth: boolean;
  snapUnit: TSnapUnit | null;
}

export interface IWalkContext {
  newerEdgeWorld?: number;
  newerCoverageStart?: Date;
  olderEdgeWorld?: number;
}

export type TSnapUnit = "week" | "month" | "year";

const SNAP_UNITS: TSnapUnit[] = ["year", "month", "week"];

// Stops a lone commit annexing a year. Weeks are ungated by design.
const UNIT_MIN_SPAN_DAYS: Record<TSnapUnit, number> = {
  week: 1,
  month: 14,
  year: 180,
};

const unitStart = (unit: TSnapUnit, day: Date, weekStartsOn: Day): Date => {
  if (unit === "week") {
    return startOfWeek(day, { weekStartsOn });
  }
  return unit === "month" ? startOfMonth(day) : startOfYear(day);
};

export const unitEnd = (
  unit: TSnapUnit,
  day: Date,
  weekStartsOn: Day
): Date => {
  if (unit === "week") {
    return startOfDay(endOfWeek(day, { weekStartsOn }));
  }
  return startOfDay(unit === "month" ? endOfMonth(day) : endOfYear(day));
};

export const spansWholeUnits = (
  coverageStart: Date,
  coverageEnd: Date,
  unit: TSnapUnit,
  weekStartsOn: Day
) => {
  if (!isSameDay(unitStart(unit, coverageStart, weekStartsOn), coverageStart)) {
    return false;
  }
  if (!isSameDay(unitEnd(unit, coverageEnd, weekStartsOn), coverageEnd)) {
    return false;
  }
  return (
    unit !== "week" ||
    differenceInCalendarDays(coverageEnd, coverageStart) === 6
  );
};

export const walkDays = (
  days: IDayGroup[],
  scale: number,
  locale: string,
  context: IWalkContext = {}
): IDateBucket[] => {
  if (days.length === 0) {
    return [];
  }

  const weekStartsOn = getWeekStartDay(locale) as Day;
  const now = new Date();

  const olderEdgeAt = (index: number) =>
    olderEdgeOf(days, index, context.olderEdgeWorld);
  const newerEdgeAt = (index: number) =>
    newerEdgeOf(days, index, context.newerEdgeWorld);

  const panelWidthAt = (newestIndex: number, oldestIndex: number) =>
    newerEdgeAt(newestIndex) - olderEdgeAt(oldestIndex);

  const chooseSnap = (
    bucketStart: Date,
    commitEnd: Date,
    interiorCoverageEnd: Date | null,
    index: number,
    newestIndex: number,
    widthWorld: number
  ) => {
    for (const unit of SNAP_UNITS) {
      const boundary = unitStart(unit, bucketStart, weekStartsOn);
      if (isAfter(unitEnd(unit, boundary, weekStartsOn), now)) {
        continue;
      }
      const unitEndAtCommit = unitEnd(unit, commitEnd, weekStartsOn);
      const coverageEnd =
        interiorCoverageEnd ??
        (isAfter(unitEndAtCommit, now) ? commitEnd : unitEndAtCommit);
      if (
        differenceInCalendarDays(commitEnd, bucketStart) + 1 <
        UNIT_MIN_SPAN_DAYS[unit]
      ) {
        continue;
      }
      let lastIndex = index;
      while (
        lastIndex + 1 < days.length &&
        days[lastIndex + 1].dayMs >= boundary.getTime()
      ) {
        lastIndex += 1;
      }
      const addedWidth = days[index].minX - days[lastIndex].minX;
      if (addedWidth > DATE_AXIS_SNAP_TOLERANCE * widthWorld) {
        continue;
      }
      if (
        lastIndex === days.length - 1 &&
        boundary.getTime() < days[days.length - 1].dayMs
      ) {
        continue;
      }
      const snappedLabel = formatBucketLabel(
        {
          startDay: boundary,
          endDay: spansWholeUnits(boundary, coverageEnd, unit, weekStartsOn)
            ? coverageEnd
            : commitEnd,
        },
        locale
      );
      if (
        panelWidthAt(newestIndex, lastIndex) * scale <
        measureLabelWidth(snappedLabel, DATE_AXIS_LABEL_FONT) +
          DATE_AXIS_LABEL_PADDING_PX
      ) {
        continue;
      }
      return { unit, boundary, lastIndex, coverageEnd };
    }
    return null;
  };

  const buckets: IDateBucket[] = [];
  let newerEdge = newerEdgeAt(0);
  let newestDayIndex = 0;
  let newerCoverageStart: Date | null = context.newerCoverageStart ?? null;
  while (newestDayIndex < days.length) {
    let oldestDayIndex = newestDayIndex;
    let label = "";
    let olderEdge = 0;
    let fitsAtClose = false;
    for (;;) {
      const reachedOldest = oldestDayIndex === days.length - 1;
      olderEdge = olderEdgeAt(oldestDayIndex);
      label = formatBucketLabel(
        {
          startDay: new Date(days[oldestDayIndex].dayMs),
          endDay: new Date(days[newestDayIndex].dayMs),
        },
        locale
      );
      const fits =
        panelWidthAt(newestDayIndex, oldestDayIndex) * scale >=
        measureLabelWidth(label, DATE_AXIS_LABEL_FONT) +
          DATE_AXIS_LABEL_PADDING_PX;
      fitsAtClose = fits;
      if (fits || reachedOldest) {
        break;
      }
      oldestDayIndex += 1;
    }

    const commitEnd = new Date(days[newestDayIndex].dayMs);
    const interiorCoverageEnd = newerCoverageStart
      ? addDays(newerCoverageStart, -1)
      : null;
    const earnedItsOwnDay = oldestDayIndex === newestDayIndex && fitsAtClose;
    const snap = earnedItsOwnDay
      ? null
      : chooseSnap(
          new Date(days[oldestDayIndex].dayMs),
          commitEnd,
          interiorCoverageEnd,
          oldestDayIndex,
          newestDayIndex,
          panelWidthAt(newestDayIndex, oldestDayIndex)
        );

    let coverageStart = new Date(days[oldestDayIndex].dayMs);
    let coverageEnd = interiorCoverageEnd ?? commitEnd;
    if (snap) {
      oldestDayIndex = snap.lastIndex;
      olderEdge = olderEdgeAt(oldestDayIndex);
      coverageStart = snap.boundary;
      coverageEnd = snap.coverageEnd;
    }

    const endDay =
      snap &&
      spansWholeUnits(coverageStart, coverageEnd, snap.unit, weekStartsOn)
        ? coverageEnd
        : commitEnd;

    label = formatBucketLabel({ startDay: coverageStart, endDay }, locale);

    buckets.push({
      startDay: coverageStart,
      endDay,
      xStartWorld: olderEdge,
      xEndWorld: newerEdge,
      label,
      isOldest:
        oldestDayIndex === days.length - 1 &&
        context.olderEdgeWorld === undefined,
      isNewest: newestDayIndex === 0 && context.newerEdgeWorld === undefined,
      isUnderWidth:
        panelWidthAt(newestDayIndex, oldestDayIndex) * scale <
        measureLabelWidth(label, DATE_AXIS_LABEL_FONT) +
          DATE_AXIS_LABEL_PADDING_PX,
      snapUnit: snap?.unit ?? null,
    });

    newerCoverageStart = coverageStart;
    newerEdge = olderEdge;
    newestDayIndex = oldestDayIndex + 1;
  }

  return buckets;
};
