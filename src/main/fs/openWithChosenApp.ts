// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { execFile, spawn } from "child_process";
import path from "path";
import { promisify } from "util";

import { dialog, type BrowserWindow } from "electron";

import { uiStrings } from "../uiStrings";

const execFileAsync = promisify(execFile);

// Full paths so a planted rundll32.exe or open earlier on PATH is never run.
const windowsRundll32 = () =>
  path.join(
    process.env.SystemRoot ?? "C:\\Windows",
    "System32",
    "rundll32.exe"
  );
const macOpen = "/usr/bin/open";

// Shows the OS's own app picker for one file. Linux has no standard picker,
// so the renderer does not offer the item there and this refuses it.
export async function openWithChosenApp(
  fullPath: string,
  window: BrowserWindow | null
): Promise<void> {
  if (process.platform === "win32") {
    // OpenAs_RunDLL reads the rest of the command line as the path, unquoted,
    // so the path must reach it verbatim: Node's quoting would break it.
    await new Promise<void>((resolve, reject) => {
      const child = spawn(
        windowsRundll32(),
        [`shell32.dll,OpenAs_RunDLL ${fullPath}`],
        { detached: true, stdio: "ignore", windowsVerbatimArguments: true }
      );
      child.once("error", reject);
      child.once("spawn", () => {
        child.unref();
        resolve();
      });
    });
    return;
  }

  if (process.platform === "darwin") {
    const strings = uiStrings().openWith;
    const options: Electron.OpenDialogOptions = {
      title: strings.title,
      buttonLabel: strings.button,
      defaultPath: "/Applications",
      properties: ["openFile"],
      filters: [{ name: strings.applications, extensions: ["app"] }],
    };
    const result = window
      ? await dialog.showOpenDialog(window, options)
      : await dialog.showOpenDialog(options);
    if (result.canceled || result.filePaths.length === 0) return;
    await execFileAsync(macOpen, ["-a", result.filePaths[0], fullPath]);
    return;
  }

  throw new Error("Open with is not supported on this platform");
}
