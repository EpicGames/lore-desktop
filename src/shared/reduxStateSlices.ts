// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Main writes one row per key and refuses any other, so a renderer (or a
// plugin with raw ipcRenderer) cannot pick the row it writes.
export const PERSISTED_SLICE_KEYS = [
  "global",
  "auth",
  "branches",
  "users",
  "servers",
  "repositories",
  "repositoryView",
  "pendingViewApply",
] as const;

export type PersistedSliceKey = (typeof PERSISTED_SLICE_KEYS)[number];

export type ReduxStateSlices = Partial<Record<PersistedSliceKey, unknown>>;

// The sync save cannot reject across sendSync, so failure travels as a value.
export type SaveReduxStateSyncResult =
  | { ok: true }
  | { ok: false; error: string };

export const isPersistedSliceKey = (key: string): key is PersistedSliceKey =>
  (PERSISTED_SLICE_KEYS as readonly string[]).includes(key);
