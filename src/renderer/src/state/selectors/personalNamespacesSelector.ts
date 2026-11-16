// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSelector } from "@reduxjs/toolkit";

import type { RootState } from "../store";

export const selectKnownPersonalNamespaces = createSelector(
  [
    (state: RootState) => state.repositories.list,
    (state: RootState) => state.repositories.currentUserOrgName,
  ],
  (list, currentUserOrgName) => {
    const names = new Set<string>();
    if (!currentUserOrgName) return names;
    for (const repo of Object.values(list)) {
      if (repo?.orgName && repo.orgName === currentUserOrgName) {
        names.add(repo.orgName);
      }
    }
    return names;
  }
);
