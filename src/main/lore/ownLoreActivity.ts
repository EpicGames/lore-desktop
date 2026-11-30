// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { resolve } from "path";

import { REPOSITORY_WATCH_DEBOUNCE_MS } from "@shared/fs";

// A command's last .lore write reaches the watcher up to one debounce after it
// ends; the margin covers fs event delivery lag.
const OWN_ACTIVITY_QUIET_MS = REPOSITORY_WATCH_DEBOUNCE_MS + 500;
// Long enough that an outside change landing inside it is likely, short enough
// that the follow-up refresh (itself quicker than this) can never retrigger.
const LONG_ACTIVITY_MS = 5_000;
// A change ignored during a short period is replayed on the next window focus,
// e.g. a CLI commit followed by switching back to the app; older ones are stale.
const FOCUS_REPLAY_MAX_AGE_MS = 10 * 60_000;
// The first busy period after a replay is its refresh even if it queued first.
// Capped so a refresh the renderer skipped can't hide later, unrelated work.
const REPLAY_REFRESH_START_MS = 30_000;

interface RepositoryActivity {
  repositoryPath: string;
  running: number;
  periodStartedAt: number;
  lastEndedAt?: number;
  ignoredChange: boolean;
  ignoredInShortPeriodAt?: number;
  replayedAt?: number;
  // Started right after a replay: its own .lore writes must not be flagged,
  // or a slow refresh would replay itself again and again.
  isReplayRefresh: boolean;
  timer?: ReturnType<typeof setTimeout>;
}

const activity: Record<string, RepositoryActivity> = Object.create(null);
let missedChangeListener: ((repositoryPath: string) => void) | null = null;

const keyOf = (repositoryPath: string) => {
  const resolved = resolve(repositoryPath);
  return process.platform === "win32" ? resolved.toLowerCase() : resolved;
};

const isActive = (entry: RepositoryActivity | undefined, now: number) =>
  !!entry &&
  (entry.running > 0 ||
    (entry.lastEndedAt !== undefined &&
      now - entry.lastEndedAt < OWN_ACTIVITY_QUIET_MS));

function sendReplay(entry: RepositoryActivity) {
  entry.replayedAt = Date.now();
  missedChangeListener?.(entry.repositoryPath);
}

function settleWhenQuiet(entry: RepositoryActivity) {
  clearTimeout(entry.timer);
  entry.timer = setTimeout(() => {
    entry.timer = undefined;
    // Every end() re-arms this timer, so nothing running means the quiet time
    // has passed; a Date.now() check fails when the timer fires 1 ms early.
    if (entry.running > 0) return;
    const ignored = entry.ignoredChange;
    entry.ignoredChange = false;
    if (!ignored) return;
    const wasLong =
      (entry.lastEndedAt ?? entry.periodStartedAt) - entry.periodStartedAt >=
      LONG_ACTIVITY_MS;
    if (wasLong) {
      entry.ignoredInShortPeriodAt = undefined;
      sendReplay(entry);
    } else {
      entry.ignoredInShortPeriodAt = Date.now();
    }
  }, OWN_ACTIVITY_QUIET_MS);
}

export function beginOwnLoreActivity(repositoryPath: string): () => void {
  if (!repositoryPath) return () => {};
  const key = keyOf(repositoryPath);
  const now = Date.now();
  let entry = activity[key];
  if (!entry) {
    entry = activity[key] = {
      repositoryPath,
      running: 0,
      periodStartedAt: now,
      ignoredChange: false,
      isReplayRefresh: false,
    };
  } else if (!isActive(entry, now)) {
    entry.periodStartedAt = now;
    entry.ignoredChange = false;
    entry.isReplayRefresh =
      entry.replayedAt !== undefined &&
      now - entry.replayedAt < REPLAY_REFRESH_START_MS;
    entry.replayedAt = undefined;
  }
  entry.running++;
  const tracked = entry;
  let ended = false;
  return () => {
    if (ended) return;
    ended = true;
    tracked.running = Math.max(0, tracked.running - 1);
    tracked.lastEndedAt = Date.now();
    if (tracked.running === 0) settleWhenQuiet(tracked);
  };
}

// True while Desktop's own Lore commands may still be behind a .lore change.
export function isOwnLoreActivity(
  repositoryPath: string,
  now = Date.now()
): boolean {
  return isActive(activity[keyOf(repositoryPath)], now);
}

// A change whose first write came before the busy period began can't be one
// of that period's own writes, e.g. a CLI commit just before a click.
export function isCausedByOwnLoreActivity(
  repositoryPath: string,
  firstEventAt: number,
  now = Date.now()
): boolean {
  const entry = activity[keyOf(repositoryPath)];
  return isActive(entry, now) && firstEventAt >= entry!.periodStartedAt;
}

// An outside change ignored during a long busy period would otherwise wait for
// some unrelated refresh; remember it so the period's end replays one signal.
export function noteIgnoredMetaChange(repositoryPath: string) {
  const entry = activity[keyOf(repositoryPath)];
  if (entry && !entry.isReplayRefresh) entry.ignoredChange = true;
}

// Called on window focus. Bounded by the user's own focus changes, so a replay's
// refresh writing .lore can't loop.
export function replayIgnoredMetaChangesOnFocus(now = Date.now()) {
  for (const entry of Object.values(activity)) {
    const ignoredAt = entry.ignoredInShortPeriodAt;
    if (ignoredAt === undefined || isActive(entry, now)) continue;
    entry.ignoredInShortPeriodAt = undefined;
    if (now - ignoredAt < FOCUS_REPLAY_MAX_AGE_MS) sendReplay(entry);
  }
}

export function onMissedMetaChange(
  listener: (repositoryPath: string) => void
): () => void {
  missedChangeListener = listener;
  return () => {
    if (missedChangeListener === listener) missedChangeListener = null;
  };
}

export function isSameLoreRepository(a: string, b: string): boolean {
  return keyOf(a) === keyOf(b);
}

export function __resetOwnLoreActivityForTests() {
  for (const key of Object.keys(activity)) {
    clearTimeout(activity[key].timer);
    delete activity[key];
  }
  missedChangeListener = null;
}
