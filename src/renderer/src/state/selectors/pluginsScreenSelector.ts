// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSelector } from "@reduxjs/toolkit";

import type { RootState } from "../store";
import type { PluginRecord } from "@shared/plugins/pluginRecord";

export const selectPluginsScreenOpen = (state: RootState) =>
  state.pluginsScreen.open;

export const selectSelectedPluginId = (state: RootState) =>
  state.pluginsScreen.selectedId;

export const selectHideDisabled = (state: RootState) =>
  state.pluginsScreen.hideDisabled;

export const selectPluginRecords = (state: RootState) =>
  state.pluginsScreen.records;

export const selectPluginsListStatus = (state: RootState) =>
  state.pluginsScreen.listStatus;

export const selectPluginsListError = (state: RootState) =>
  state.pluginsScreen.listError;

export const selectPluginInstallState = (state: RootState) =>
  state.pluginsScreen.install;

export const selectInstallRunning = (state: RootState) =>
  state.pluginsScreen.install.running;

export const selectRecentlyInstalledIds = (state: RootState) =>
  state.pluginsScreen.recentlyInstalledIds;

export const selectPendingToggleIds = (state: RootState) =>
  state.pluginsScreen.pendingToggleIds;

export const selectInstalledPluginCount = (state: RootState) =>
  state.pluginsScreen.records.length;

// Just-installed plugins go first: the snapshot from main is not in install
// order, so otherwise a new plugin can land anywhere in a long list.
export const selectVisiblePlugins = createSelector(
  [selectPluginRecords, selectHideDisabled, selectRecentlyInstalledIds],
  (records, hideDisabled, recentlyInstalledIds): PluginRecord[] => {
    const visible = hideDisabled
      ? records.filter((r) => !r.userDisabled)
      : records;

    if (recentlyInstalledIds.length === 0) return visible;

    const byId: Record<string, PluginRecord> = Object.create(null);
    for (const record of visible) {
      byId[record.id] = record;
    }

    const pinned: PluginRecord[] = [];
    const pinnedIds: Record<string, true> = Object.create(null);
    for (const id of recentlyInstalledIds) {
      const record = byId[id];
      if (!record) continue;
      pinned.push(record);
      pinnedIds[id] = true;
    }

    if (pinned.length === 0) return visible;

    return [...pinned, ...visible.filter((r) => !pinnedIds[r.id])];
  }
);

export const selectSelectedPlugin = createSelector(
  [selectPluginRecords, selectSelectedPluginId],
  (records, id): PluginRecord | undefined =>
    id ? records.find((r) => r.id === id) : undefined
);
