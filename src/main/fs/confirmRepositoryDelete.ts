// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { dialog, type BrowserWindow } from "electron";

import { uiLanguage, uiStrings, type UiLanguage } from "../uiStrings";

const trashName = (language: UiLanguage): string => {
  const isWindows = process.platform === "win32";
  if (language === "zh") return isWindows ? "回收站" : "废纸篓";
  if (language === "ja") return "ゴミ箱";
  if (language === "ko") return "휴지통";
  return isWindows ? "Recycle Bin" : "Trash";
};

export function uncommittedChangesWarning(count: number | null): string {
  const strings = uiStrings().deleteRepository;
  const trash = trashName(uiLanguage());
  if (count === null) return strings.uncheckable;
  if (count === 0) return strings.noChanges;
  return strings.uncommitted(count, trash);
}

// Main's own confirmation, so a renderer cannot delete by calling the IPC
// directly. Cancel is the default: Enter must not move a repository.
export async function confirmRepositoryDelete(
  parent: BrowserWindow,
  shownPath: string,
  uncommittedChanges: number | null
): Promise<boolean> {
  const strings = uiStrings().deleteRepository;
  const trash = trashName(uiLanguage());
  const { response } = await dialog.showMessageBox(parent, {
    type: "warning",
    buttons: [strings.moveToTrash(trash), strings.cancel],
    defaultId: 1,
    cancelId: 1,
    title: strings.title,
    message: strings.message(shownPath, trash),
    detail: uncommittedChangesWarning(uncommittedChanges),
  });
  return response === 0;
}
