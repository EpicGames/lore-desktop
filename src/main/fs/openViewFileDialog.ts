// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { readFile, stat } from "fs/promises";

import { splitViewFileContent } from "@shared/viewFileRules";
import { BrowserWindow, dialog } from "electron";
import log from "electron-log";

import { MAX_VIEW_FILE_BYTES, MAX_VIEW_RULES } from "../lore/viewFile";
import { uiStrings } from "../uiStrings";

import type { OpenViewFileResult } from "@shared/fs";

// Native picker + read + rule-split in one round trip, with no path ever
// reaching the renderer (unlike OPEN_FILE): the switch dialog previews the
// raw content, the clone dialog seeds a custom view from the split rules.
export async function handleOpenViewFile(
  event: Electron.IpcMainInvokeEvent
): Promise<OpenViewFileResult> {
  const window = BrowserWindow.fromWebContents(event.sender);
  if (!window) {
    log.error("Could not find the BrowserWindow instance for the sender.");
    return { canceled: true, content: null };
  }

  const strings = uiStrings().openViewFile;
  const result = await dialog.showOpenDialog(window, {
    title: strings.title,
    properties: ["openFile"],
    filters: [
      { name: strings.viewFiles, extensions: ["view", "txt"] },
      { name: strings.allFiles, extensions: ["*"] },
    ],
  });

  if (result.canceled || result.filePaths.length === 0) {
    return { canceled: true, content: null };
  }

  const filePath = result.filePaths[0];
  try {
    const { size } = await stat(filePath);
    if (size > MAX_VIEW_FILE_BYTES) {
      return {
        canceled: false,
        content: null,
        error: `File is ${size} bytes, over the ${MAX_VIEW_FILE_BYTES}-byte limit`,
      };
    }

    const content = await readFile(filePath, "utf8");
    const viewRules = splitViewFileContent(content);
    if (viewRules.length > MAX_VIEW_RULES) {
      return {
        canceled: false,
        content: null,
        error: `File has ${viewRules.length} rules, over the ${MAX_VIEW_RULES} limit`,
      };
    }

    return { canceled: false, content, viewRules };
  } catch (err) {
    // A raw fs error (e.g. ENOENT) embeds the path; only its code is safe to
    // forward, keeping the "never reaches the renderer" guarantee on failure
    // too, not just on success.
    const code =
      err instanceof Error && "code" in err ? String(err.code) : undefined;
    return {
      canceled: false,
      content: null,
      error: code
        ? `Failed to read the file (${code})`
        : "Failed to read the file",
    };
  }
}
