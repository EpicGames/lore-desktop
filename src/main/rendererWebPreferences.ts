// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import path from "path";

import type { WebPreferences } from "electron";

// Shared by the main window and the console view. The preload only needs
// electron's renderer modules, so the Chromium sandbox stays on; the build
// fails if the preload bundle starts requiring anything the sandbox cannot
// load (scripts/verifyPreloadSandbox.cjs).
export function rendererWebPreferences(
  mainDir: string,
  isPackaged: boolean
): WebPreferences {
  return {
    preload: path.join(mainDir, "../preload/index.js"),
    sandbox: true,
    contextIsolation: true,
    nodeIntegration: false,
    devTools: !isPackaged,
  };
}
