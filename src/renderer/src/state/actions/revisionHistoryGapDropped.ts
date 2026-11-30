// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createAction } from "@reduxjs/toolkit";

export const revisionHistoryGapDropped = createAction<{
  repositoryId: string;
  branchId: string;
  hashes: string[];
}>("lore/revisionHistory/gapDropped");
