// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSelector } from "@reduxjs/toolkit";

import type { InFlightClone } from "../slices/cloneSlice";
import type { RootState } from "../store";

const selectInFlightCloneMap = (state: RootState) => state.clone.inFlight;

export const selectInFlightClones = createSelector(
  [selectInFlightCloneMap],
  (inFlight): InFlightClone[] => Object.values(inFlight)
);

// Null-prototype: keys are user-controlled repository URLs and local paths.
export const selectCloningRepositoryUrls = createSelector(
  [selectInFlightClones],
  (clones) => {
    const urls: Record<string, true> = Object.create(null);
    for (const clone of clones) urls[clone.repositoryUrl] = true;
    return urls;
  }
);

export const selectCloningLocalPaths = createSelector(
  [selectInFlightClones],
  (clones) => {
    const paths: Record<string, true> = Object.create(null);
    for (const clone of clones) paths[clone.localPath] = true;
    return paths;
  }
);
