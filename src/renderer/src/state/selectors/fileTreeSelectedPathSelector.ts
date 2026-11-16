// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSelector } from "@reduxjs/toolkit";
import {
  matchConflictsFlowPath,
  matchFileBrowserPath,
  matchSubmitFlowPath,
  safeDecode,
} from "@renderer/utils/urlHelpers";

import type { RootState } from "../store";

export const fileTreeSelectedPathSelector = createSelector(
  [(state: RootState) => state.router.location?.pathname],
  (pathName) => {
    const path = pathName || "";
    const fileBrowserMatch = matchFileBrowserPath(path);
    const conflictsFlowMatch = matchConflictsFlowPath(path);
    const submitFlowMatch = matchSubmitFlowPath(path);
    const match = fileBrowserMatch || conflictsFlowMatch || submitFlowMatch;
    return match ? `/${safeDecode(match.params["*"]) ?? ""}` : "";
  }
);
