// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { BrowserWindow, dialog } from "electron";

type ShowMessageBox = (
  opts: Electron.MessageBoxOptions
) => Promise<{ response: number }>;

// Long enough that a plugin cannot re-prompt in a loop after the user says no.
const DECLINE_COOLDOWN_MS = 30_000;

// "Don't share" is the default and the cancel answer: Enter or Escape must not grant.
const GRANT_DIALOG: Electron.MessageBoxOptions = {
  type: "question",
  buttons: ["Share diagnostics", "Don't share"],
  defaultId: 1,
  cancelId: 1,
  title: "Lore Desktop",
  message: "Share diagnostics with Epic?",
  detail:
    "Lore Desktop will send timings of Lore commands, with no file names, paths, branch names or commit messages.",
};

export const defaultShowMessageBox: ShowMessageBox = (opts) => {
  const parent = BrowserWindow.getFocusedWindow();
  return parent
    ? dialog.showMessageBox(parent, opts)
    : dialog.showMessageBox(opts);
};

// Plugins share window.api, so the consent channel alone must never turn
// sharing on; only the user's answer in a native dialog can.
export function createGrantConfirmer(deps: {
  showMessageBox: ShowMessageBox;
  now?: () => number;
}): { confirm(): Promise<boolean> } {
  const now = deps.now ?? Date.now;
  let pending: Promise<boolean> | undefined;
  let declinedAt = -Infinity;

  async function ask(): Promise<boolean> {
    let granted = false;
    try {
      const { response } = await deps.showMessageBox({ ...GRANT_DIALOG });
      granted = response === 0;
    } catch {
      granted = false;
    }
    if (!granted) declinedAt = now();
    return granted;
  }

  return {
    confirm(): Promise<boolean> {
      if (pending) return pending;
      if (now() - declinedAt < DECLINE_COOLDOWN_MS) {
        return Promise.resolve(false);
      }
      pending = ask().finally(() => {
        pending = undefined;
      });
      return pending;
    },
  };
}
