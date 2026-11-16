// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { ipcEvent } from "@shared/ipcEvents";

import { getInProgressCommands } from "../utils/inProgressCommands";

export type ConsoleSend = (channel: ipcEvent, ...args: unknown[]) => void;

// The console only receives lore events while expanded, and collapsing wipes
// what it had. So expanding replays everything still running, carrying the
// events buffered while it was collapsed; collapsing resets it.
export function applyConsoleExpansion(
  wasExpanded: boolean,
  isExpanded: boolean,
  send: ConsoleSend
) {
  if (!wasExpanded && isExpanded) {
    send(ipcEvent.CONSOLE_REPLAY_IN_PROGRESS, getInProgressCommands());
  } else if (wasExpanded && !isExpanded) {
    send(ipcEvent.CONSOLE_RESET);
  }
}
