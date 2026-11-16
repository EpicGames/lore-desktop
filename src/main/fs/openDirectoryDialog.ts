// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { existsSync } from "fs";

import { dialog } from "electron";
import log from "electron-log";

import { recordDialogPick } from "./repositoryRegistry";

import type { DirectoryPickPurpose, OpenDirectoryResult } from "@shared/fs";
import type { BrowserWindow } from "electron";

// Main's wording, not the renderer's: the user sees what the pick is for, and
// the pick grants only that (recordDialogPick).
const DIALOG_TEXT: Record<
  DirectoryPickPurpose,
  { title: string; buttonLabel: string }
> = {
  "existing-repository": {
    title: "Add an Existing Repository",
    buttonLabel: "Add Repository",
  },
  "new-repository-location": {
    title: "Choose Where to Create the Repository",
    buttonLabel: "Choose",
  },
};
const GENERIC_TEXT = { title: "Open Folder", buttonLabel: "Open Folder" };

function dialogText(purpose: unknown) {
  return purpose === "existing-repository" ||
    purpose === "new-repository-location"
    ? DIALOG_TEXT[purpose]
    : GENERIC_TEXT;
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

  const result = await dialog.showOpenDialog(window, {
    ...dialogText(purpose),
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
