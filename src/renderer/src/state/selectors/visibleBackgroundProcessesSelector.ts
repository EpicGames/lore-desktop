// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSelector } from "@reduxjs/toolkit";
import { shallowEqual } from "react-redux";

import type { RootState } from "../store";

// Returns the previous array when the visible rows are unchanged, so hidden
// rows coming and going don't re-render the toast or re-send to the console.
export const visibleBackgroundProcessesSelector = createSelector(
  [(state: RootState) => state.backgroundProcesses.processes],
  (processes) =>
    processes.some((row) => row.isDeferred)
      ? processes.filter((row) => !row.isDeferred)
      : processes,
  { memoizeOptions: { resultEqualityCheck: shallowEqual } }
);
