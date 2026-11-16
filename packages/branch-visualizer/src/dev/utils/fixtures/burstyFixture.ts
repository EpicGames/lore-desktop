// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { localTimestamp } from "./commitSchedule.js";
import { singleBranchFixture } from "./singleBranchFixture.js";

// Concentrated rather than spread, so a burst day earns its own label beside
// quiet stretches that collapse into a range.
const MONTHS = [1, 2, 3, 4, 5, 6];
const BURST_DAYS_OF_MONTH = [5, 15, 25];
const COMMITS_PER_BURST_DAY = 10;

const buildTimestamps = (): number[] => {
  const timestamps: number[] = [];
  for (const month of MONTHS) {
    for (const dayOfMonth of BURST_DAYS_OF_MONTH) {
      for (let i = 0; i < COMMITS_PER_BURST_DAY; i += 1) {
        timestamps.push(localTimestamp(2024, month, dayOfMonth, 9 + i));
      }
    }
  }
  return timestamps.sort((a, b) => a - b);
};

export const burstyFixture = singleBranchFixture({
  id: "bursty",
  label: "Bursty (~30 commits/mo, 3 burst days)",
  timestampsMsAscending: buildTimestamps(),
  messagePrefix: "Burst commit",
});
