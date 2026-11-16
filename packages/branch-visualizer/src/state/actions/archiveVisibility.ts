// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createAction } from "@reduxjs/toolkit";

export const archivedBranchesVisibilityChanged = createAction<{
  hidden: string[];
  shown: string[];
}>("branches/archivedBranchesVisibilityChanged");
