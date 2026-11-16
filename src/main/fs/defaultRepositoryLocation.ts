// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { mkdirSync } from "fs";
import path from "path";

import { ipcEvent } from "@shared/ipcEvents";
import log from "electron-log";

import { grantStandingParentCapability } from "./repositoryRegistry";

// The picker default for clone and create. Main computes it from the home
// directory alone, so clones into it are registered without a dialog pick;
// the renderer's own choices (last-used, typed) are not.
export function initDefaultRepositoryLocationIPC(
  ipcMain: Electron.IpcMain,
  getHomeDir: () => string
): void {
  const defaultLocation = () => path.join(getHomeDir(), "repositories");
  // Granted now, not on first request: a renderer that remembers this folder
  // as last-used never asks for the default.
  grantStandingParentCapability(defaultLocation());

  ipcMain.handle(ipcEvent.APP_GET_HOME_DIR, () => {
    const defaultDir = defaultLocation();
    // recursive:true is also the exists check — it succeeds on an existing
    // directory, so there is no window between the test and the create. A
    // failure is not fatal: the renderer uses this only as a picker default.
    try {
      mkdirSync(defaultDir, { recursive: true });
    } catch (e) {
      log.warn(
        `Could not create the default repositories directory at ${defaultDir}: ${(e as Error).message}`
      );
    }
    return defaultDir;
  });
}
