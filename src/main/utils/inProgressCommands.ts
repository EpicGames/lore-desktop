// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type { LoreEvent } from "@lore-vcs/sdk/types/events";
import type { InProgressCommand, InvokeArguments } from "@shared/invoke";

// Most recent events kept per command: the tail is what a progress row needs,
// and the command's opening event is kept beside it so the row still has a
// header once the tail has moved past it. Trimming runs in chunks, so a
// command holds between cap and cap + its trim slack.
export const REPLAY_EVENTS_PER_COMMAND = 200;

// Hard ceiling on retained events across all commands, retained openings
// included. Once reached nothing further is retained — no per-command
// exemption — so the buffer cannot grow with the number of commands in
// flight. First come wins, which is the right priority: a user-initiated write
// starts before the watcher-driven reads its own tree churn triggers.
export const REPLAY_EVENTS_TOTAL = 2000;

// Hard ceiling on how many commands hold a buffer at once. Commands past it are
// still tracked, so the replay still lists them; they just carry no events.
// Bounds the entry bookkeeping independently of the event budget.
export const REPLAY_BUFFERED_COMMANDS_MAX = 64;

// Events whose text payload is this long are not buffered. Far above any
// readable message, so nothing diagnosable is lost, and the fields checked are
// the only unbounded strings lore emits — a per-event JSON.stringify would cost
// more than the buffer saves.
export const REPLAY_MAX_EVENT_TEXT = 4096;

// Trim at most this far past a command's cap, so the splice cost is amortised
// over a run of pushes instead of shifting the tail on every event past the
// cap. Capped at the command's own cap so a tiny cap keeps a tiny slack.
export const REPLAY_TRIM_CHUNK = 64;

type CommandEntry = {
  args: InvokeArguments;
  createdAt: string;
  startSeq: number;
  // False for commands past REPLAY_BUFFERED_COMMANDS_MAX.
  buffering: boolean;
  cap: number;
  trimAt: number;
  opening: LoreEvent | null;
  tail: LoreEvent[];
  // Set once trimming has dropped the opening event out of `tail`; from then on
  // the opening is held separately and counts one against the budget.
  trimmed: boolean;
};

// Keyed by renderer-supplied command ids.
const commands: Record<string, CommandEntry> = Object.create(null);

let retainedEvents = 0;
let bufferingCommands = 0;
let nextStartSeq = 1;

// Never buffered and never given a slot: Branch Explorer fires one
// revisionHistory walk per branch, hundreds at once, which would otherwise
// take every slot and the whole budget before a user's switch starts. The line
// is volume, not cancellability — repositoryClone and a scanning
// repositoryStatus are cancellable reads whose detail the console exists for.
function isHighVolumeRead(loreLibCall: string): boolean {
  switch (loreLibCall) {
    case "revisionHistory":
    case "branchList":
    case "fileHistory":
    case "fileDiff":
      return true;
    default:
      return false;
  }
}

function hasOversizedText(event: LoreEvent): boolean {
  const data = (event as { data?: { message?: unknown; errorInner?: unknown } })
    .data;
  if (!data) return false;
  return (
    (typeof data.message === "string" &&
      data.message.length > REPLAY_MAX_EVENT_TEXT) ||
    (typeof data.errorInner === "string" &&
      data.errorInner.length > REPLAY_MAX_EVENT_TEXT)
  );
}

function retainedBy(entry: CommandEntry): number {
  return entry.tail.length + (entry.trimmed ? 1 : 0);
}

function releaseCommand(commandId: string) {
  const entry = commands[commandId];
  if (!entry) return;
  retainedEvents -= retainedBy(entry);
  if (entry.buffering) bufferingCommands--;
  delete commands[commandId];
}

export function trackCommandStart(args: InvokeArguments) {
  // Release first: a repeated commandId would otherwise leak its predecessor's
  // events into the running totals and permanently shrink the budget.
  releaseCommand(args.commandId);

  const buffering =
    !isHighVolumeRead(args.loreLibCall) &&
    bufferingCommands < REPLAY_BUFFERED_COMMANDS_MAX;
  if (buffering) bufferingCommands++;

  const cap = REPLAY_EVENTS_PER_COMMAND;

  commands[args.commandId] = {
    args,
    createdAt: new Date().toISOString(),
    startSeq: nextStartSeq++,
    buffering,
    cap,
    trimAt: cap + Math.min(REPLAY_TRIM_CHUNK, cap),
    opening: null,
    tail: [],
    trimmed: false,
  };
}

export function recordCommandEvents(commandId: string, events: LoreEvent[]) {
  const entry = commands[commandId];
  // A command that already ended keeps no buffer: nothing will replay it, and
  // recreating an entry here would leak one per late flush.
  if (!entry?.buffering) return;

  for (const event of events) {
    if (retainedEvents >= REPLAY_EVENTS_TOTAL) return;
    if (hasOversizedText(event)) continue;

    entry.opening ??= event;
    entry.tail.push(event);
    retainedEvents++;

    if (entry.tail.length > entry.trimAt) {
      const dropped = entry.tail.length - entry.cap;
      entry.tail.splice(0, dropped);
      retainedEvents -= dropped;
      if (!entry.trimmed) {
        // The opening left the tail but is still held, so it keeps costing one.
        entry.trimmed = true;
        retainedEvents++;
      }
    }
  }
}

export function trackCommandEnd(commandId: string) {
  releaseCommand(commandId);
}

export function getInProgressCommands(): InProgressCommand[] {
  return Object.values(commands).map((entry) => ({
    args: entry.args,
    createdAt: entry.createdAt,
    startSeq: entry.startSeq,
    events:
      entry.trimmed && entry.opening
        ? [entry.opening, ...entry.tail]
        : entry.tail,
  }));
}

export function clearInProgressCommands() {
  for (const key of Object.keys(commands)) {
    delete commands[key];
  }
  retainedEvents = 0;
  bufferingCommands = 0;
}
