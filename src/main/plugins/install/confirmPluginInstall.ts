// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { BrowserWindow, dialog } from "electron";

import { uiStrings } from "../../uiStrings";
import { displayPath } from "../../utils/displayPath";

import type { InstallApprovalRequest } from "./installPluginFromZip";

export function describeInstall(request: InstallApprovalRequest): {
  message: string;
  detail: string;
  confirm: string;
} {
  // Escaped: the id, version and file name all come from the zip.
  const strings = uiStrings().installPlugin;
  const id = displayPath(request.pluginId);
  const version = displayPath(request.version);
  const zipName = displayPath(request.zipName);
  if (request.existingVersion !== undefined) {
    return {
      message: strings.replaceMessage(
        id,
        displayPath(request.existingVersion),
        version
      ),
      detail: strings.from(zipName, strings.runsCode),
      confirm: strings.replace,
    };
  }
  return {
    message: strings.installMessage(id, version),
    detail: strings.from(zipName, strings.runsCode),
    confirm: strings.install,
  };
}

// Cancel is the default: Enter must not install code.
export async function confirmPluginInstall(
  sender: Electron.WebContents | undefined,
  request: InstallApprovalRequest
): Promise<boolean> {
  const strings = uiStrings().installPlugin;
  const { message, detail, confirm } = describeInstall(request);
  const options: Electron.MessageBoxOptions = {
    type: "warning",
    buttons: [confirm, strings.cancel],
    defaultId: 1,
    cancelId: 1,
    title: strings.title,
    message,
    detail,
  };
  const parent = sender ? BrowserWindow.fromWebContents(sender) : null;
  const { response } = parent
    ? await dialog.showMessageBox(parent, options)
    : await dialog.showMessageBox(options);
  return response === 0;
}
