// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { localTimestamp } from "./commitSchedule.js";
import { singleBranchFixture } from "./singleBranchFixture.js";

// The only rebuild state where the newest clamp fires: one bucket that is both
// terminals, so both clamps apply to the same panel and it expands past its own
// bounds in both directions with a filler either side.
export const minimalHistoryFixture = singleBranchFixture({
  id: "minimal-history",
  label: "Minimal history (2 commits, one bucket)",
  timestampsMsAscending: [
    localTimestamp(2024, 8, 5, 12),
    localTimestamp(2024, 8, 6, 12),
  ],
  messagePrefix: "Minimal commit",
});
