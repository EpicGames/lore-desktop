// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  IN_FLIGHT_PUSH_INTERVAL_MS,
  IN_FLIGHT_REVEAL_MS,
  MAX_LOCK_HOLDERS,
} from "@shared/inFlightCommands";

import type {
  InFlightCommand,
  InFlightLockHolder,
  InFlightPhase,
  InFlightSummary,
  InFlightTrigger,
} from "@shared/inFlightCommands";

// Reads the app issues on its own schedule; everything else is a user action
// unless the renderer says otherwise.
const BACKGROUND_COMMANDS: Record<string, true> = Object.assign(
  Object.create(null),
  {
    repositoryStatus: true,
    repositoryInfo: true,
    repositoryList: true,
    branchList: true,
    revisionHistory: true,
  }
);

export function defaultTrigger(
  command: string,
  claimed: unknown
): InFlightTrigger {
  if (claimed === "user" || claimed === "background") return claimed;
  return BACKGROUND_COMMANDS[command] ? "background" : "user";
}

const MAX_QUEUE_WAIT_MS = 60 * 60 * 1000;

export interface InFlightCommandsDeps {
  now(): number;
  schedule(fn: () => void, ms: number): () => void;
  push(summary: InFlightSummary): void;
}

export interface BeginInfo {
  command: string;
  repositoryPath: string;
  trigger: InFlightTrigger;
  cancellable: boolean;
  queuedAt?: number;
}

interface Entry extends Omit<BeginInfo, "queuedAt"> {
  phase: InFlightPhase;
  startedAt: number;
}

// Tracks running commands and pushes a summary only while one is older than
// the reveal threshold: nothing is scheduled or sent while the app is idle or
// every command is quick.
export function createInFlightCommands(deps: InFlightCommandsDeps) {
  // Keyed by the renderer's commandId.
  const entries: Record<string, Entry> = Object.create(null);
  let cancelTimer: (() => void) | undefined;
  let timerDueAt = Infinity;
  let revealed = false;

  const holdersOf = (self: Entry): InFlightLockHolder[] | undefined => {
    if (!self.repositoryPath) return undefined;
    const holders: InFlightLockHolder[] = [];
    for (const id of Object.keys(entries)) {
      const other = entries[id];
      if (
        other === self ||
        other.repositoryPath !== self.repositoryPath ||
        other.phase === "waitingForLock" ||
        other.phase === "queued"
      ) {
        continue;
      }
      holders.push({
        command: other.command,
        trigger: other.trigger,
        startedAt: other.startedAt,
      });
    }
    holders.sort((a, b) => a.startedAt - b.startedAt);
    return holders.slice(0, MAX_LOCK_HOLDERS);
  };

  const summarize = (now: number): InFlightSummary => {
    const commands: InFlightCommand[] = [];
    for (const commandId of Object.keys(entries)) {
      const entry = entries[commandId];
      // A lock waiter is shown at once whatever its age, for the lock banner.
      const isWaiting = entry.phase === "waitingForLock";
      if (!isWaiting && now - entry.startedAt < IN_FLIGHT_REVEAL_MS) continue;
      commands.push({
        commandId,
        command: entry.command,
        repositoryPath: entry.repositoryPath,
        phase: entry.phase,
        trigger: entry.trigger,
        cancellable: entry.cancellable,
        startedAt: entry.startedAt,
        ...(isWaiting ? { lockHolders: holdersOf(entry) } : {}),
      });
    }
    commands.sort((a, b) => a.startedAt - b.startedAt);
    return { commands };
  };

  const scheduleEvaluate = (delay: number) => {
    cancelTimer = deps.schedule(evaluate, delay);
    timerDueAt = deps.now() + delay;
  };

  const evaluate = () => {
    cancelTimer = undefined;
    timerDueAt = Infinity;
    const ids = Object.keys(entries);
    if (ids.length === 0) return;
    const now = deps.now();
    const summary = summarize(now);
    if (summary.commands.length > 0) {
      revealed = true;
      deps.push(summary);
      scheduleEvaluate(IN_FLIGHT_PUSH_INTERVAL_MS);
      return;
    }
    if (revealed) {
      revealed = false;
      deps.push(summary);
    }
    let oldest = now;
    for (const id of ids) oldest = Math.min(oldest, entries[id].startedAt);
    scheduleEvaluate(Math.max(1, IN_FLIGHT_REVEAL_MS - (now - oldest)));
  };

  return {
    begin(commandId: string, info: BeginInfo): void {
      if (entries[commandId]) return;
      const now = deps.now();
      const { queuedAt, ...rest } = info;
      const isPlausible =
        typeof queuedAt === "number" &&
        Number.isFinite(queuedAt) &&
        queuedAt <= now &&
        now - queuedAt <= MAX_QUEUE_WAIT_MS;
      entries[commandId] = {
        ...rest,
        phase: "queued",
        startedAt: isPlausible ? queuedAt : now,
      };
      const delay = Math.max(
        1,
        IN_FLIGHT_REVEAL_MS - (now - entries[commandId].startedAt)
      );
      if (!cancelTimer || now + delay < timerDueAt) {
        cancelTimer?.();
        scheduleEvaluate(delay);
      }
    },

    setPhase(commandId: string, phase: InFlightPhase): void {
      const entry = entries[commandId];
      if (!entry || entry.phase === phase) return;
      const wasWaiting = entry.phase === "waitingForLock";
      entry.phase = phase;
      // A lock wait is reported at once, and so is its end: the banner reads
      // its holders from these pushes, and the next tick would show a stale cause.
      // Results are reported at once too: the command ends right after delivery.
      if (
        phase === "waitingForLock" ||
        phase === "showingResults" ||
        wasWaiting
      ) {
        cancelTimer?.();
        evaluate();
      }
    },

    end(commandId: string): void {
      if (!entries[commandId]) return;
      delete entries[commandId];
      if (Object.keys(entries).length > 0) return;
      cancelTimer?.();
      cancelTimer = undefined;
      timerDueAt = Infinity;
      if (revealed) {
        revealed = false;
        deps.push({ commands: [] });
      }
    },
  };
}
