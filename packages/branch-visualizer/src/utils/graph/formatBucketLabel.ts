// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { differenceInCalendarDays } from "date-fns";

import i18nInstance from "../../config/i18n";

export interface IDateBucketRange {
  startDay: Date;
  endDay: Date;
}

const WEEK_OF_KEY = "dateAxis.weekOf";
const MONDAY_FALLBACK_FIRST_DAY = 1;

interface ILocaleWeekInfo {
  firstDay: number;
}
interface ILocaleWithWeekInfo {
  getWeekInfo?: () => ILocaleWeekInfo;
  weekInfo?: ILocaleWeekInfo;
}

const readWeekStartDay = (locale: string): number => {
  const localeInfo = new Intl.Locale(locale) as Intl.Locale &
    ILocaleWithWeekInfo;
  // Stage 3 and untyped: V8 shipped `weekInfo` before `getWeekInfo()` was settled.
  const info = localeInfo.getWeekInfo?.() ?? localeInfo.weekInfo;
  const firstDay = info?.firstDay ?? MONDAY_FALLBACK_FIRST_DAY;
  return firstDay % 7; // ISO 1..7 (Mon..Sun) -> Date#getDay 0..6 (Sun..Sat)
};

interface ILocaleFormatters {
  day: Intl.DateTimeFormat;
  month: Intl.DateTimeFormat;
  monthRange: Intl.DateTimeFormat;
  year: Intl.DateTimeFormat;
  weekStartsOn: number;
}

// Constructing these per call is the walk's dominant cost; they never change.
const byLocale = new Map<string, ILocaleFormatters>();

const formattersFor = (locale: string): ILocaleFormatters => {
  const cached = byLocale.get(locale);
  if (cached) {
    return cached;
  }
  const built: ILocaleFormatters = {
    day: new Intl.DateTimeFormat(locale, {
      month: "short",
      day: "numeric",
      year: "numeric",
    }),
    month: new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" }),
    monthRange: new Intl.DateTimeFormat(locale, {
      month: "short",
      year: "numeric",
    }),
    year: new Intl.DateTimeFormat(locale, { year: "numeric" }),
    weekStartsOn: readWeekStartDay(locale),
  };
  byLocale.set(locale, built);
  return built;
};

const isSameCalendarDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

const lastDateOfMonth = (year: number, month: number) =>
  new Date(year, month + 1, 0).getDate();

const isFullMonthSpan = (start: Date, end: Date) =>
  start.getDate() === 1 &&
  end.getDate() === lastDateOfMonth(end.getFullYear(), end.getMonth());

const isFullYearSpan = (start: Date, end: Date) =>
  start.getFullYear() === end.getFullYear() &&
  start.getMonth() === 0 &&
  start.getDate() === 1 &&
  end.getMonth() === 11 &&
  end.getDate() === 31;

export const getWeekStartDay = (locale: string): number =>
  formattersFor(locale).weekStartsOn;

const isFullWeekSpan = (start: Date, end: Date, weekStartsOn: number) =>
  differenceInCalendarDays(end, start) === 6 && start.getDay() === weekStartsOn;

export const formatBucketLabel = (
  bucket: IDateBucketRange,
  locale: string
): string => {
  const { startDay, endDay } = bucket;
  const fmt = formattersFor(locale);

  if (isFullYearSpan(startDay, endDay)) {
    return fmt.year.format(startDay);
  }

  if (isFullMonthSpan(startDay, endDay)) {
    const sameMonth =
      startDay.getFullYear() === endDay.getFullYear() &&
      startDay.getMonth() === endDay.getMonth();
    return sameMonth
      ? fmt.month.format(startDay)
      : fmt.monthRange.formatRange(startDay, endDay);
  }

  if (isFullWeekSpan(startDay, endDay, fmt.weekStartsOn)) {
    return i18nInstance.t(WEEK_OF_KEY, {
      lng: locale,
      date: fmt.day.format(startDay),
    });
  }

  if (isSameCalendarDay(startDay, endDay)) {
    return fmt.day.format(startDay);
  }

  return fmt.day.formatRange(startDay, endDay);
};
