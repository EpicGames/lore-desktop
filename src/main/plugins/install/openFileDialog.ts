// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { existsSync } from "fs";

import { BrowserWindow, dialog } from "electron";
import log from "electron-log";

import { pickedPaths } from "./pickedPaths";
import { uiStrings } from "../../uiStrings";

import type {
  OpenFileFilter,
  OpenFileOptions,
  OpenFileResult,
} from "@shared/fs";

// Native file picker for the renderer. Registered by src/main/index.ts on
// ipcEvent.OPEN_FILE; the path it returns is the only install source the
// renderer can name, and main re-validates it on the way back in.
export async function handleOpenFile(
  event: Electron.IpcMainInvokeEvent,
  options?: OpenFileOptions
): Promise<OpenFileResult> {
  const window = BrowserWindow.fromWebContents(event.sender);
  if (!window) {
    log.error("Could not find the BrowserWindow instance for the sender.");
    return { canceled: true, path: null };
  }

  const { defaultPath, filters } = sanitizeOptions(options);

  const result = await dialog.showOpenDialog(window, {
    title: uiStrings().openFile.title,
    properties: ["openFile"],
    ...(filters ? { filters } : {}),
    // Skip a stale (deleted) last-used path so the picker falls back cleanly.
    ...(defaultPath && existsSync(defaultPath) ? { defaultPath } : {}),
  });

  if (result.canceled || result.filePaths.length === 0) {
    return { canceled: true, path: null };
  }

  const picked = result.filePaths[0];
  pickedPaths.record(picked);
  return { canceled: false, path: picked };
}

// The renderer is untrusted: anything that is not the declared shape is
// dropped rather than forwarded to the native dialog.
function sanitizeOptions(raw: unknown): {
  defaultPath?: string;
  filters?: OpenFileFilter[];
} {
  if (typeof raw !== "object" || raw === null) return {};
  const options = raw as Record<string, unknown>;

  const defaultPath =
    typeof options.defaultPath === "string" &&
    !options.defaultPath.includes("\0")
      ? options.defaultPath
      : undefined;

  const filters = Array.isArray(options.filters)
    ? options.filters.filter(isOpenFileFilter)
    : undefined;

  return {
    ...(defaultPath ? { defaultPath } : {}),
    ...(filters && filters.length > 0 ? { filters } : {}),
  };
}

function isOpenFileFilter(candidate: unknown): candidate is OpenFileFilter {
  if (typeof candidate !== "object" || candidate === null) return false;
  const filter = candidate as Record<string, unknown>;
  return (
    typeof filter.name === "string" &&
    Array.isArray(filter.extensions) &&
    filter.extensions.every((extension) => typeof extension === "string")
  );
}
