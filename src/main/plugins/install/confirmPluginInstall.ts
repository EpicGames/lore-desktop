// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { BrowserWindow, dialog } from "electron";

import { displayPath } from "../../utils/displayPath";

import type { InstallApprovalRequest } from "./installPluginFromZip";

export function describeInstall(request: InstallApprovalRequest): {
  message: string;
  detail: string;
  confirm: string;
} {
  // Escaped: the id, version and file name all come from the zip.
  const id = displayPath(request.pluginId);
  const version = displayPath(request.version);
  const zipName = displayPath(request.zipName);
  const runsCode =
    "Plugins run code inside Lore Desktop with access to your repositories. Continue only if you trust where this plugin came from.";
  if (request.existingVersion !== undefined) {
    return {
      message: `Replace ${id} ${displayPath(request.existingVersion)} with version ${version}?`,
      detail: `From ${zipName}. ${runsCode}`,
      confirm: "Replace",
    };
  }
  return {
    message: `Install ${id} ${version}?`,
    detail: `From ${zipName}. ${runsCode}`,
    confirm: "Install",
  };
}

// Cancel is the default: Enter must not install code.
export async function confirmPluginInstall(
  sender: Electron.WebContents | undefined,
  request: InstallApprovalRequest
): Promise<boolean> {
  const { message, detail, confirm } = describeInstall(request);
  const options: Electron.MessageBoxOptions = {
    type: "warning",
    buttons: [confirm, "Cancel"],
    defaultId: 1,
    cancelId: 1,
    title: "Install Plugin",
    message,
    detail,
  };
  const parent = sender ? BrowserWindow.fromWebContents(sender) : null;
  const { response } = parent
    ? await dialog.showMessageBox(parent, options)
    : await dialog.showMessageBox(options);
  return response === 0;
}
