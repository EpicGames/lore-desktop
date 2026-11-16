// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { localTimestamp } from "./commitSchedule.js";
import { singleBranchFixture } from "./singleBranchFixture.js";

const DENSE_MONTH = 8;
const DENSE_DAYS = 20;
const COMMITS_PER_DENSE_DAY = 4;

// A lone commit at each end, far from a dense middle. The oldest bucket then has
// nothing left to absorb and is emitted under-width, so the terminal clamp has
// to expand it into the filler. Dense enough in between that every middle day
// earns its own label at full zoom, leaving the terminals as the only narrow
// panels. The newest end stays a range until the patch layer lands: a rebuild
// grows the newest bucket until its label fits, so only a commit arriving on an
// uncovered day can give it a single-commit panel.
const buildTimestamps = (): number[] => {
  const timestamps = [localTimestamp(2024, 6, 1, 12)];
  for (let day = 1; day <= DENSE_DAYS; day += 1) {
    for (let i = 0; i < COMMITS_PER_DENSE_DAY; i += 1) {
      timestamps.push(localTimestamp(2024, DENSE_MONTH, day, 9 + i));
    }
  }
  timestamps.push(localTimestamp(2024, 10, 15, 12));
  return timestamps;
};

export const terminalExpansionFixture = singleBranchFixture({
  id: "terminal-expansion",
  label: "Terminal expansion (lone first/last commit)",
  timestampsMsAscending: buildTimestamps(),
  messagePrefix: "Terminal commit",
});
