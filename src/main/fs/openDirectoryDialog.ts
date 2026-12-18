// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { existsSync } from "fs";

import { dialog } from "electron";
import log from "electron-log";

import { uiStrings } from "../uiStrings";
import { recordDialogPick } from "./repositoryRegistry";

import type { OpenDirectoryResult } from "@shared/fs";
import type { BrowserWindow } from "electron";

// Main's wording, not the renderer's: the user sees what the pick is for, and
// the pick grants only that (recordDialogPick).
function dialogText(purpose: unknown) {
  const strings = uiStrings();
  if (purpose === "existing-repository") return strings.pickRepository;
  if (purpose === "new-repository-location") {
    return strings.pickNewRepositoryLocation;
  }
  return strings.openFolder;
}

// OPEN_DIRECTORY.
export async function openDirectoryForPurpose(
  window: BrowserWindow | null,
  purpose: unknown,
  defaultPath: unknown
): Promise<OpenDirectoryResult> {
  if (!window) {
    log.error("Could not find the BrowserWindow instance for the sender.");
    return { canceled: true, path: null };
  }

  const text = dialogText(purpose);
  const result = await dialog.showOpenDialog(window, {
    title: text.title,
    buttonLabel: text.button,
    properties: ["openDirectory"],
    // Skip a stale (deleted) last-used path so the picker falls back cleanly.
    ...(typeof defaultPath === "string" &&
    defaultPath &&
    existsSync(defaultPath)
      ? { defaultPath }
      : {}),
  });

  if (result.canceled || result.filePaths.length === 0) {
    return { canceled: true, path: null };
  }

  recordDialogPick(result.filePaths[0], purpose);
  return { canceled: false, path: result.filePaths[0] };
}
