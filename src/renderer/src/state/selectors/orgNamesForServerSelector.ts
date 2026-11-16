// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSelector } from "@reduxjs/toolkit";

import type { RootState } from "../store";

const selectRepositoriesCache = (state: RootState) =>
  state.servers.repositoriesCache;

// Returns sorted distinct org names for a server, or null if the server has no
// cached repo list yet (null vs. empty array lets callers distinguish "not loaded"
// from "loaded but no orgs").
export const selectOrgNamesForServer = createSelector(
  [selectRepositoriesCache, (_: RootState, serverUrl: string) => serverUrl],
  (cache, serverUrl) => {
    const repos = cache[serverUrl];
    if (!repos) return null;
    const seen = new Set<string>();
    for (const repo of repos) {
      if (repo.orgName) seen.add(repo.orgName);
    }
    return [...seen].sort((a, b) =>
      a.localeCompare(b, undefined, { sensitivity: "base" })
    );
  }
);
