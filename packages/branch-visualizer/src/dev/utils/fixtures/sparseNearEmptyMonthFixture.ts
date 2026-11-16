// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { daysInMonth, localTimestamp } from "./commitSchedule.js";
import { mulberry32 } from "./random.js";
import { singleBranchFixture } from "./singleBranchFixture.js";

const COMMITS_PER_MONTH = 20;
const YEAR = 2024;

const buildMonthTimestamps = (
  month: number,
  count: number,
  seed: number
): number[] => {
  const rng = mulberry32(seed);
  const totalDays = daysInMonth(YEAR, month);
  const days = new Set<number>();
  while (days.size < count) {
    days.add(1 + Math.floor(rng() * totalDays));
  }
  return [...days]
    .sort((a, b) => a - b)
    .map((day) => localTimestamp(YEAR, month, day, 12));
};

// Mirrors the "near-empty September" unit test: dense neighbours around a
// month holding one commit.
const buildTimestamps = (): number[] => [
  ...buildMonthTimestamps(7, COMMITS_PER_MONTH, 700),
  ...buildMonthTimestamps(8, COMMITS_PER_MONTH, 800),
  localTimestamp(YEAR, 9, 15, 12),
  ...buildMonthTimestamps(10, COMMITS_PER_MONTH, 1000),
];

export const sparseNearEmptyMonthFixture = singleBranchFixture({
  id: "sparse-near-empty-month",
  label: "Sparse (~20 commits/mo, near-empty Sep)",
  timestampsMsAscending: buildTimestamps(),
  messagePrefix: "Sparse commit",
});
