// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { dialog, type BrowserWindow } from "electron";

const TRASH_NAME = process.platform === "win32" ? "Recycle Bin" : "Trash";

export function uncommittedChangesWarning(count: number | null): string {
  if (count === null) {
    return "Lore Desktop could not check this repository for uncommitted changes.";
  }
  if (count === 0) return "There are no uncommitted changes.";
  const noun = count === 1 ? "change" : "changes";
  return `It has ${count} uncommitted ${noun}, which go to the ${TRASH_NAME} with it.`;
}

// Main's own confirmation, so a renderer cannot delete by calling the IPC
// directly. Cancel is the default: Enter must not move a repository.
export async function confirmRepositoryDelete(
  parent: BrowserWindow,
  shownPath: string,
  uncommittedChanges: number | null
): Promise<boolean> {
  const { response } = await dialog.showMessageBox(parent, {
    type: "warning",
    buttons: [`Move to ${TRASH_NAME}`, "Cancel"],
    defaultId: 1,
    cancelId: 1,
    title: "Delete Repository",
    message: `Move ${shownPath} to the ${TRASH_NAME}?`,
    detail: uncommittedChangesWarning(uncommittedChanges),
  });
  return response === 0;
}
