// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSlice, type PayloadAction } from "@reduxjs/toolkit";

import type { RemoteRepositoryEntry } from "../actions/loreRepositoryList";
import type { RemoteServer } from "@shared/remoteServer";

export interface IServersState {
  list: RemoteServer[];
  // Keyed by server URL. Persisted so favourite flags survive offline/restart.
  repositoriesCache: Record<string, RemoteRepositoryEntry[]>;
}

export const initialState: IServersState = {
  list: [],
  // Object.create(null) — keys are user-typed server URLs, so a server named
  // `__proto__` or `toString` must not collide with Object.prototype.
  repositoriesCache: Object.create(null),
};

const serversSlice = createSlice({
  name: "serversSlice",
  initialState,
  reducers: {
    addServer: (state, action: PayloadAction<RemoteServer>) => {
      state.list.push(action.payload);
    },
    removeServer: (state, action: PayloadAction<string>) => {
      state.list = state.list.filter((s) => s.name !== action.payload);
    },
    updateServer: (
      state,
      action: PayloadAction<{ oldName: string; name: string; url: string }>
    ) => {
      const server = state.list.find((s) => s.name === action.payload.oldName);
      if (!server) return;
      if (server.url !== action.payload.url) {
        const cached = state.repositoriesCache[server.url];
        if (cached) {
          state.repositoriesCache[action.payload.url] = cached;
          delete state.repositoriesCache[server.url];
        }
      }
      server.name = action.payload.name;
      server.url = action.payload.url;
    },
    reorderServers: (
      state,
      action: PayloadAction<{ from: number; to: number }>
    ) => {
      const { from, to } = action.payload;
      const [item] = state.list.splice(from, 1);
      state.list.splice(to, 0, item);
    },
    cacheRepositories: (
      state,
      action: PayloadAction<{
        serverUrl: string;
        repos: RemoteRepositoryEntry[];
      }>
    ) => {
      // Merge fresh fetch with existing cache: preserve favourite flags for
      // entries still present, drop them implicitly for entries no longer in
      // the fresh list.
      const previous = state.repositoriesCache[action.payload.serverUrl] ?? [];
      const previousById: Record<string, RemoteRepositoryEntry> = {};
      for (const entry of previous) previousById[entry.id] = entry;
      state.repositoriesCache[action.payload.serverUrl] =
        action.payload.repos.map((entry) => {
          const prev = previousById[entry.id];
          if (!prev) return entry;
          // Preserve favourite + resolved creator username across re-fetches.
          return {
            ...entry,
            isFavorite: prev.isFavorite ? true : entry.isFavorite,
            creatorUsername: prev.creatorUsername,
          };
        });
    },
    // Stores resolved creator usernames (by repo id) on cached remote entries.
    setRemoteRepositoryCreators: (
      state,
      action: PayloadAction<{
        serverUrl: string;
        byId: Record<string, string>;
      }>
    ) => {
      const list = state.repositoriesCache[action.payload.serverUrl];
      if (!list) return;
      for (const entry of list) {
        const name = action.payload.byId[entry.id];
        if (name !== undefined) entry.creatorUsername = name;
      }
    },
    toggleRemoteFavorite: (
      state,
      action: PayloadAction<{ serverUrl: string; repoId: string }>
    ) => {
      const list = state.repositoriesCache[action.payload.serverUrl];
      if (!list) return;
      const entry = list.find((r) => r.id === action.payload.repoId);
      if (entry) entry.isFavorite = !entry.isFavorite;
    },
  },
});

export const {
  addServer,
  removeServer,
  updateServer,
  reorderServers,
  cacheRepositories,
  setRemoteRepositoryCreators,
  toggleRemoteFavorite,
} = serversSlice.actions;
export default serversSlice.reducer;
