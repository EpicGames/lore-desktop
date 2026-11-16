// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Thin wrapper that constructs MainPluginRuntime and delegates to its
// start() method. Kept as a separate entry point so existing callers
// (src/main/index.ts, the test harness's defaultInitOpts pattern) can keep
// calling initPluginManager(options) without touching the runtime class.

import { MainPluginRuntime } from "../MainPluginRuntime";

import type { InitPluginManagerOptions } from "./state";

export async function initPluginManager(
  options: InitPluginManagerOptions
): Promise<void> {
  const runtime = new MainPluginRuntime({
    ipcMain: options.ipcMain,
    devPaths: options.devPaths,
    createDevWatcher: options.createDevWatcher,
    mainWindow: options.mainWindow,
    getWebContents: options.getWebContents,
    getCurrentRepository: options.getCurrentRepository,
  });
  await runtime.start();
}
