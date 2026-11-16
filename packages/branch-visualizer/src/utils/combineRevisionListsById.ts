// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type {
  IInitialStateType,
  IRevisionData,
} from "../state/slices/revisionsSlice";
import type { LoreLocation } from "../types/types";

export const combineRevisionsById = (revisions: IInitialStateType["list"]) => {
  const combinedMap: Record<string, IRevisionData> = {};
  for (const location of Object.keys(revisions)) {
    const typedLocation = location as LoreLocation;
    for (const branchId of Object.keys(revisions[typedLocation])) {
      const branchRevisions = revisions[location as LoreLocation][branchId];
      if (!branchRevisions) {
        continue;
      }
      for (const revision of Object.values(branchRevisions)) {
        if (!combinedMap[revision.revision]) {
          combinedMap[revision.revision] = revision;
        }
      }
    }
  }
  return combinedMap;
};
