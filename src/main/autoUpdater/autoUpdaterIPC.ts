// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { readFile } from "fs/promises";
import path from "path";

import { ipcEvent } from "@shared/ipcEvents";
import { app, type IpcMain } from "electron";

import {
  checkForUpdates,
  downloadUpdate,
  getPendingUpdateVersion,
  installUpdate,
} from "./autoUpdater";

import type { ChangelogEntry } from "@shared/autoUpdater";

// Legal documents shipped via electron-builder extraResources. They are static
// for the app's lifetime, so each is read once and cached.
const LICENSES_FILE_NAME = "THIRD_PARTY_LICENSES.txt";
const NOTICE_FILE_NAME = "NOTICE.md";
const MIT_LICENSE_FILE_NAME = "LICENSE";
const CHANGELOG_FILE_NAME = "CHANGELOG.json";
const cachedDocs: Record<string, string> = Object.create(null);

// The notice and the license sit side by side at the repo root; the other
// documents are in resources/.
const REPO_ROOT_DOCS = [NOTICE_FILE_NAME, MIT_LICENSE_FILE_NAME];

// Resolves a bundled resource: process.resourcesPath when packaged, its place
// in the repo in dev.
function resourceFilePath(fileName: string): string {
  if (app.isPackaged) return path.join(process.resourcesPath, fileName);
  const devDir = REPO_ROOT_DOCS.includes(fileName)
    ? "../.."
    : "../../resources";
  return path.join(__dirname, devDir, fileName);
}

async function readBundledDoc(fileName: string): Promise<string> {
  if (!(fileName in cachedDocs)) {
    cachedDocs[fileName] = await readFile(resourceFilePath(fileName), "utf-8");
  }
  return cachedDocs[fileName];
}

export function initAutoUpdaterIPC(ipcMain: IpcMain): void {
  ipcMain.handle(ipcEvent.APP_GET_VERSION, () => {
    return app.getVersion();
  });

  ipcMain.handle(ipcEvent.APP_GET_LICENSES, () =>
    readBundledDoc(LICENSES_FILE_NAME)
  );

  ipcMain.handle(ipcEvent.APP_GET_NOTICE, () =>
    readBundledDoc(NOTICE_FILE_NAME)
  );

  ipcMain.handle(ipcEvent.APP_GET_MIT_LICENSE, () =>
    readBundledDoc(MIT_LICENSE_FILE_NAME)
  );

  ipcMain.handle(
    ipcEvent.APP_GET_CHANGELOG,
    async (): Promise<ChangelogEntry[]> => {
      try {
        const raw = await readBundledDoc(CHANGELOG_FILE_NAME);
        return JSON.parse(raw) as ChangelogEntry[];
      } catch {
        return [];
      }
    }
  );

  ipcMain.handle(ipcEvent.APP_GET_PENDING_UPDATE, () => {
    return getPendingUpdateVersion();
  });

  ipcMain.handle(ipcEvent.APP_CHECK_FOR_UPDATES, async () => {
    await checkForUpdates();
  });

  ipcMain.handle(ipcEvent.APP_DOWNLOAD_UPDATE, async () => {
    await downloadUpdate();
  });

  ipcMain.handle(ipcEvent.APP_INSTALL_UPDATE, () => {
    installUpdate();
  });
}

export function shutdownAutoUpdaterIPC(): void {
  // No cleanup needed for now
}
