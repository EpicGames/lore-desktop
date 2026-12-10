// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { watch, promises as fsp } from "fs";
import { dirname, resolve, sep as PATH_SEP } from "path";

import { MAX_PENDING_PATHS, REPOSITORY_WATCH_DEBOUNCE_MS } from "@shared/fs";
import log from "electron-log";
import { debounce } from "radash";

import { VIEW_FILE_NAME } from "./readActiveViewRules";

import type {
  FsChangeSet,
  MetaChangeKind,
  RepositoryMetaChange,
} from "@shared/fs";
import type { FSWatcher } from "fs";

type EntryInfo = { mtimeMs: number; size: number; isDir: boolean };

const META_KIND_BY_NAME: Readonly<Record<string, MetaChangeKind>> =
  Object.assign(Object.create(null), {
    "config.toml": "config",
    lock: "lock",
    [VIEW_FILE_NAME]: "view",
    id: "identity",
    instance: "identity",
  });

// Takes a name relative to the metadata folder. Only the kind leaves this
// function: the name must never reach IPC, a record or a log.
export function classifyMetaEntry(relativeName: string): MetaChangeKind {
  const first = relativeName.split(/[\\/]/, 1)[0];
  const known = META_KIND_BY_NAME[first];
  if (known) return known;
  if (first.endsWith(".lock")) return "lock";
  return "other";
}

const EXTRA_CREATED_TIME_WINDOW = 1500;
const DEBOUNCE_CHANGES_MS = REPOSITORY_WATCH_DEBOUNCE_MS;

// Steady churn keeps resetting the debounce; flush at least this often anyway.
export const FLUSH_MAX_WAIT_MS = 10_000;

// The index only tells added from modified and skips unchanged entries, so
// dropping it costs extra reports, never missed ones.
export const MAX_INDEX_ENTRIES = 200_000;

export const WATCH_RESTART_DELAY_MS = 1_000;
export const MAX_WATCH_RESTARTS = 3;

// Deepest folder holding both paths, by whole path segments.
export function commonAncestor(a: string, b: string): string {
  if (a === b) return a;
  const as = a.split(PATH_SEP);
  const bs = b.split(PATH_SEP);
  let i = 0;
  while (i < as.length && i < bs.length && as[i] === bs[i]) i++;
  return as.slice(0, i).join(PATH_SEP) || PATH_SEP;
}

// Separator count stands in for depth; split() allocates per path.
function depthOf(p: string): number {
  let count = 0;
  for (let i = 0; i < p.length; i++) {
    if (p[i] === PATH_SEP) count++;
  }
  return count;
}

// Drops any path that already has a kept ancestor, so a reported parent folder
// stands in for everything beneath it.
//
// Walks each path's own ancestor chain instead of scanning every kept path: a
// directory already in the index lands in `modified`, never `added`, so a large
// `added` batch shares no kept ancestor and the old scan went quadratic.
export function squashByAncestry(paths: string[]): string[] {
  if (paths.length <= 1) return paths;

  // Shallowest first, so an ancestor is decided before its descendants;
  // collation alone does not guarantee a parent sorts before its child.
  const sorted = [...new Set(paths)].sort((a, b) => {
    const depth = depthOf(a) - depthOf(b);
    return depth !== 0 ? depth : a.localeCompare(b);
  });

  const kept = new Set<string>();
  const keep: string[] = [];

  for (const p of sorted) {
    let covered = false;

    for (let cur = p; ; ) {
      const cut = cur.lastIndexOf(PATH_SEP);
      if (cut <= 0) break;
      const parent = cur.slice(0, cut);
      if (kept.has(parent)) {
        covered = true;
        break;
      }
      cur = parent;
    }

    if (!covered) {
      keep.push(p);
      kept.add(p);
    }
  }

  return keep;
}

const META_CHANGE_LOG_LIMIT = 10;

// Names the .lore entries behind a meta-change signal, to tell our own writes
// from an outside commit. Capped: one scan can touch thousands of entries.
export function createMetaChangeLog(limit = META_CHANGE_LOG_LIMIT) {
  let names = new Set<string>();
  let events = 0;
  let truncated = false;
  let firstEventAt: number | undefined;
  return {
    add(name: string, at = Date.now()) {
      events++;
      firstEventAt ??= at;
      if (names.has(name)) return;
      if (names.size < limit) names.add(name);
      else truncated = true;
    },
    // When the batch's first change happened, read before drain() resets it.
    firstEventAt: () => firstEventAt,
    drain(): string {
      const shown = [...names].join(", ");
      const message = `Repository meta change (${events} events): ${shown}${truncated ? ", …" : ""}`;
      names = new Set();
      events = 0;
      truncated = false;
      firstEventAt = undefined;
      return message;
    },
  };
}

export interface WatchRepoHandle {
  close: () => void;
  // Replace the dynamic exclude set (SDK-reported .loreignore/.urcignore).
  // Events inside these paths drop silently — no stat, no meta signal.
  setExcludedPaths: (paths: string[]) => void;
}

export function watchRepo(
  repositoryPath: string,
  excludeDirs: readonly string[] = [],
  onChanges: (changes: FsChangeSet) => void,
  // Fired (debounced) when an excluded metadata dir (.lore/.urc) changes, e.g.
  // a CLI commit on the same repo. No file list — it's a repo-wide signal.
  onMetaChange:
    | ((firstEventAt: number, change: RepositoryMetaChange) => void)
    | undefined,
  // Fired instead of onChanges for a burst above MAX_PENDING_PATHS, with the
  // deepest folder holding every changed path. Its contents need a rescan.
  onOverflow: (folder: string) => void
): WatchRepoHandle {
  const repoAbs = resolve(repositoryPath);
  log.debug(`Watching repository: ${repoAbs}`);
  const startTime = Date.now();

  const index = new Map<string, EntryInfo>();
  const pending = new Set<string>();
  // Set once a burst passes MAX_PENDING_PATHS; pending stays empty until flush.
  let overflowFolder: string | null = null;

  // Static excludes (.urc/.lore) fire a repo-wide meta-change when skipped (a
  // CLI commit touches .lore). Dynamic excludes (.loreignore/.urcignore dirs
  // like node_modules) drop silently — they churn and must not trigger refresh.
  const staticExcluded = excludeDirs.map((d) => resolve(repoAbs, d));
  // A set walked by ancestor, not scanned: an ignore file can report
  // thousands of folders, and every watcher event is checked against them.
  let dynamicExcluded = new Set<string>();

  const hasPathPrefix = (p: string, dir: string) =>
    p === dir || p.startsWith(dir + PATH_SEP);

  const isStaticExcluded = (p: string) =>
    staticExcluded.some((dir) => hasPathPrefix(p, dir));
  const staticExcludedRelative = (p: string) => {
    const dir = staticExcluded.find((d) => hasPathPrefix(p, d));
    return dir === undefined ? "" : p.slice(dir.length + 1);
  };
  const isDynamicExcluded = (p: string) => {
    if (dynamicExcluded.size === 0) return false;
    for (let cur = p; cur.length > repoAbs.length; cur = dirname(cur)) {
      if (dynamicExcluded.has(cur)) return true;
    }
    return false;
  };

  const pruneIndexUnder = (dirs: string[]) => {
    if (dirs.length === 0) return;
    const prefixes = dirs.map((d) => d + PATH_SEP);
    for (const k of Array.from(index.keys())) {
      if (prefixes.some((prefix) => k.startsWith(prefix))) index.delete(k);
    }
  };

  const flushOverflow = (folder: string) => {
    overflowFolder = null;
    pending.clear();
    // Everything under the folder is unknown now; the rescan re-establishes it.
    index.delete(folder);
    pruneIndexUnder([folder]);
    log.debug(`Watcher burst overflowed; rescan requested for ${folder}`);
    onOverflow(folder);
  };

  const flush = async () => {
    if (overflowFolder !== null) {
      flushOverflow(overflowFolder);
      return;
    }
    if (pending.size === 0) return;

    const added: string[] = [];
    const modified: string[] = [];
    const deleted: string[] = [];

    const paths = Array.from(pending);
    pending.clear();
    const deletedDirs: string[] = [];

    for (const p of paths) {
      if (isStaticExcluded(p) || isDynamicExcluded(p)) continue;

      const prev = index.get(p);

      try {
        const st = await fsp.lstat(p);
        const isDir = st.isDirectory();
        const isFile = st.isFile();
        const isSymlink = st.isSymbolicLink();

        if (!isDir && !isFile && !isSymlink) continue;

        const info: EntryInfo = { mtimeMs: st.mtimeMs, size: st.size, isDir };

        if (!prev) {
          // birthtimeMs is often 0 on linux
          const createdAt =
            st.birthtimeMs && st.birthtimeMs > 0
              ? Math.max(st.birthtimeMs, st.ctimeMs ?? 0)
              : (st.ctimeMs ?? st.mtimeMs);

          // Only consult mtime when we had to fall back (birthtime is missing/unreliable).
          const isBirthtimeReliable = !!(st.birthtimeMs && st.birthtimeMs > 0);

          const existedBefore = isBirthtimeReliable
            ? createdAt < startTime - EXTRA_CREATED_TIME_WINDOW
            : createdAt < startTime - EXTRA_CREATED_TIME_WINDOW ||
              st.mtimeMs < startTime - EXTRA_CREATED_TIME_WINDOW;

          index.set(p, info);
          if (existedBefore) {
            modified.push(p);
          } else {
            added.push(p);
          }
        } else {
          if (
            prev.mtimeMs !== info.mtimeMs ||
            prev.size !== info.size ||
            prev.isDir !== info.isDir
          ) {
            index.set(p, info);
            modified.push(p);
          }
        }
      } catch {
        // stat failed: path vanished
        if (prev) {
          index.delete(p);
          deleted.push(p);

          // Children leave the index too, in one pass after the loop, and are
          // intentionally not pushed to `deleted`.
          if (prev.isDir) deletedDirs.push(p);
        } else {
          deleted.push(p);
        }
      }
    }

    pruneIndexUnder(deletedDirs);
    if (index.size > MAX_INDEX_ENTRIES) index.clear();

    // If a parent folder is reported, its children are removed from the same batch results
    const addedSquashed = squashByAncestry(added);
    const deletedSquashed = squashByAncestry(deleted);

    if (addedSquashed.length || modified.length || deletedSquashed.length) {
      log.debug(`Flushing path changes:`, {
        added: addedSquashed,
        modified,
        deleted: deletedSquashed,
      });
      onChanges({ added: addedSquashed, modified, deleted: deletedSquashed });
    }
  };

  // Trailing debounce with a maximum wait, measured from a burst's first event.
  let flushTimer: ReturnType<typeof setTimeout> | undefined;
  let burstStartedAt = 0;
  const scheduleFlush = () => {
    const now = Date.now();
    if (flushTimer === undefined) burstStartedAt = now;
    else clearTimeout(flushTimer);
    const delay = Math.max(
      0,
      Math.min(DEBOUNCE_CHANGES_MS, burstStartedAt + FLUSH_MAX_WAIT_MS - now)
    );
    flushTimer = setTimeout(() => {
      flushTimer = undefined;
      void flush();
    }, delay);
  };
  const cancelFlush = () => {
    clearTimeout(flushTimer);
    flushTimer = undefined;
  };

  const addPending = (full: string) => {
    if (overflowFolder !== null) {
      overflowFolder = commonAncestor(overflowFolder, dirname(full));
      return;
    }
    pending.add(full);
    if (pending.size <= MAX_PENDING_PATHS) return;
    let folder = dirname(full);
    for (const p of pending) folder = commonAncestor(folder, dirname(p));
    // Never wider than the repository, even if a path sits at its root.
    overflowFolder = folder.length < repoAbs.length ? repoAbs : folder;
    pending.clear();
  };

  const metaChanges = createMetaChangeLog();
  const pendingMetaKinds = new Set<MetaChangeKind>();
  const debouncedMetaFlush = onMetaChange
    ? debounce({ delay: DEBOUNCE_CHANGES_MS }, () => {
        const firstEventAt = metaChanges.firstEventAt() ?? Date.now();
        log.info(metaChanges.drain());
        const kinds = [...pendingMetaKinds].sort();
        pendingMetaKinds.clear();
        onMetaChange(firstEventAt, { kinds });
      })
    : undefined;

  const rescanRepository = () => {
    overflowFolder = repoAbs;
    pending.clear();
    scheduleFlush();
  };

  let failedRestarts = 0;
  const onWatchEvent = (_event: string, fileName: string | null) => {
    failedRestarts = 0;
    // Windows sends no name when its change buffer overflows, so anything in
    // the repository may have changed; rescan it.
    if (!fileName) {
      rescanRepository();
      return;
    }

    const full = resolve(repoAbs, fileName);
    if (isStaticExcluded(full)) {
      // Metadata dir: repo-wide signal (e.g. CLI commit).
      if (debouncedMetaFlush) {
        metaChanges.add(fileName);
        pendingMetaKinds.add(classifyMetaEntry(staticExcludedRelative(full)));
        debouncedMetaFlush();
      }
      return;
    }
    if (isDynamicExcluded(full)) return;

    addPending(full);
    scheduleFlush();
  };

  let closed = false;
  let restartTimer: ReturnType<typeof setTimeout> | undefined;
  // Capped so a watcher that fails on every start can't rescan in a loop.
  const scheduleRestart = () => {
    if (closed || failedRestarts >= MAX_WATCH_RESTARTS) return;
    failedRestarts += 1;
    restartTimer = setTimeout(() => {
      try {
        watcher = startWatcher();
        // Picks up changes made while nothing was watching.
        rescanRepository();
      } catch (restartErr) {
        log.error("Repository watch restart failed:", restartErr);
        scheduleRestart();
      }
    }, WATCH_RESTART_DELAY_MS);
  };

  const startWatcher = (): FSWatcher => {
    const next = watch(repoAbs, { recursive: true }, onWatchEvent);
    let failed = false;
    // Node stops a watcher after an error, so rescan and watch again.
    next.on("error", (err) => {
      // Handle only a watcher's first error, and none after close: a repeat
      // would schedule a second restart and leak a watcher close() can't stop.
      if (closed || failed) return;
      failed = true;
      log.error("Repository watch error:", err);
      next.close();
      rescanRepository();
      scheduleRestart();
    });
    return next;
  };
  let watcher = startWatcher();

  const setExcludedPaths = (paths: string[]) => {
    // Replaces the dynamic set only; static excludes are untouched.
    dynamicExcluded = new Set(paths.map((p) => resolve(repoAbs, p)));
    log.debug(
      `Watcher dynamic exclude set updated: ${dynamicExcluded.size} entries`
    );
  };

  return {
    close: () => {
      // A pending flush would report this repo's state after a switch.
      closed = true;
      clearTimeout(restartTimer);
      cancelFlush();
      debouncedMetaFlush?.cancel();
      watcher.close();
    },
    setExcludedPaths,
  };
}
