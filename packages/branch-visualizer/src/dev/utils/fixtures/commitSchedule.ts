// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

export const DAY_MS = 24 * 60 * 60 * 1000;

// Local time, matching how computeDateBuckets buckets by `startOfDay(new Date(timestamp))`.
export const localTimestamp = (
  year: number,
  month1to12: number,
  day: number,
  hour = 12,
  minute = 0
): number => new Date(year, month1to12 - 1, day, hour, minute, 0, 0).getTime();

export const daysInMonth = (year: number, month1to12: number): number =>
  new Date(year, month1to12, 0).getDate();
