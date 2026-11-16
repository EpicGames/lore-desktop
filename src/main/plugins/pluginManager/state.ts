// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Plugin manager state types: the immutable ValidPlugin entry shape and the
// InitPluginManagerOptions surface the initPluginManager wrapper accepts.

import type { createDevPluginWatcher } from "../dev/devPluginWatcher";
import type {
  PluginManifest,
  PluginSource,
} from "@lore-vcs/desktop-plugins-sdk";

export interface ValidPlugin {
  id: string;
  manifest: PluginManifest;
  source: PluginSource;
  path: string;
}

export interface InitPluginManagerOptions {
  ipcMain: Electron.IpcMain;
  devPaths?: string[];
  // Injectable so tests can arm dev watchers without a real fs.watch.
  createDevWatcher?: typeof createDevPluginWatcher;
  // The main BrowserWindow, required for the streaming host-command bridge.
  // Optional because some test harnesses construct the manager without a
  // real window and simply skip host-command attach.
  mainWindow?: Electron.BrowserWindow;
  // Returns every currently-connected renderer webContents; the manager
  // broadcasts plugin lifecycle + contribution deltas to each. Callback
  // form (not a captured array) because mainWindow is created
  // asynchronously and discovery may run before any renderer exists — in
  // which case it returns [] and broadcasts are no-ops.
  getWebContents: () => Electron.WebContents[];
  // Returns the currently-open repository descriptor, or null when none is
  // loaded. Used by the plugin manager for getCurrentRepository().
  getCurrentRepository: () => { path: string; name: string } | null;
}
