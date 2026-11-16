// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import config from "@shared/config";
import { isCancellable } from "@shared/loreWorker";

import type { EventsLogState } from "./ConsoleContent";
import type { InProgressCommand } from "@shared/invoke";

// Adds a new command entry and evicts the oldest entries when the cap is exceeded.
export function applyInvokeWithEviction(
  state: EventsLogState,
  commandId: string,
  commandName: string,
  metadata: unknown
): EventsLogState {
  const updated = {
    ...state,
    [commandId]: {
      commandName,
      createdAt: state[commandId]?.createdAt ?? new Date().toISOString(),
      metadata,
      inProgress: true,
      events: state[commandId]?.events ?? [],
    },
  };
  const keys = Object.keys(updated);
  if (keys.length > config.consoleMaxCommands) {
    const excess = keys.length - config.consoleMaxCommands;
    for (let i = 0; i < excess; i++) {
      delete updated[keys[i]];
    }
  }
  return updated;
}

// Seeds the log from the commands main replays when the console is expanded,
// carrying each command's buffered events so an already-running command shows
// its progress immediately rather than waiting for its next event.
export function seedFromReplay(commands: InProgressCommand[]): EventsLogState {
  const seeded: EventsLogState = {};
  for (const command of commands) {
    seeded[command.args.commandId] = {
      commandName: command.args.loreLibCall,
      createdAt: command.createdAt,
      metadata: command.args.metadata,
      inProgress: true,
      events: command.events,
    };
  }
  return seeded;
}

// The console is opened to watch the operation the user just started, so the
// newest write wins over a merely newer read: a write churns the tree, which
// fires watcher-driven status and branch-list reads after it. isCancellable's
// read set is the existing line between the two; a read is selected only when
// no write is in flight.
export function selectReplayCommandId(commands: InProgressCommand[]): string {
  let newest: InProgressCommand | undefined;
  let newestWrite: InProgressCommand | undefined;
  for (const command of commands) {
    if (!newest || command.startSeq > newest.startSeq) newest = command;
    if (isCancellable(command.args)) continue;
    if (!newestWrite || command.startSeq > newestWrite.startSeq) {
      newestWrite = command;
    }
  }
  return (newestWrite ?? newest)?.args.commandId ?? "";
}
