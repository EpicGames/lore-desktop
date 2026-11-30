// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { watch, promises as fsp } from "fs";
import { resolve, sep as PATH_SEP } from "path";

import { REPOSITORY_WATCH_DEBOUNCE_MS } from "@shared/fs";
import log from "electron-log";
import { debounce } from "radash";

import type { FsChangeSet } from "@shared/fs";

type EntryInfo = { mtimeMs: number; size: number; isDir: boolean };

const EXTRA_CREATED_TIME_WINDOW = 1500;
const DEBOUNCE_CHANGES_MS = REPOSITORY_WATCH_DEBOUNCE_MS;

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
  return {
    add(name: string) {
      events++;
      if (names.has(name)) return;
      if (names.size < limit) names.add(name);
      else truncated = true;
    },
    drain(): string {
      const shown = [...names].join(", ");
      const message = `Repository meta change (${events} events): ${shown}${truncated ? ", …" : ""}`;
      names = new Set();
      events = 0;
      truncated = false;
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
  onMetaChange?: () => void
): WatchRepoHandle {
  const repoAbs = resolve(repositoryPath);
  log.debug(`Watching repository: ${repoAbs}`);
  const startTime = Date.now();

  const index = new Map<string, EntryInfo>();
  const pending = new Set<string>();

  // Static excludes (.urc/.lore) fire a repo-wide meta-change when skipped (a
  // CLI commit touches .lore). Dynamic excludes (.loreignore/.urcignore dirs
  // like node_modules) drop silently — they churn and must not trigger refresh.
  const staticExcluded = excludeDirs.map((d) => resolve(repoAbs, d));
  let dynamicExcluded: string[] = [];

  const hasPathPrefix = (p: string, dir: string) =>
    p === dir || p.startsWith(dir + PATH_SEP);

  const isStaticExcluded = (p: string) =>
    staticExcluded.some((dir) => hasPathPrefix(p, dir));
  const isDynamicExcluded = (p: string) =>
    dynamicExcluded.some((dir) => hasPathPrefix(p, dir));

  const flush = async () => {
    if (pending.size === 0) return;

    const added: string[] = [];
    const modified: string[] = [];
    const deleted: string[] = [];

    const paths = Array.from(pending);
    pending.clear();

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

          if (prev.isDir) {
            const prefix = p + PATH_SEP;
            for (const k of Array.from(index.keys())) {
              if (k.startsWith(prefix)) {
                index.delete(k);
                // Intentionally not pushing k to `deleted`
              }
            }
          }
        } else {
          deleted.push(p);
        }
      }
    }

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

  const debouncedFlush = debounce({ delay: DEBOUNCE_CHANGES_MS }, flush);

  const metaChanges = createMetaChangeLog();
  const debouncedMetaFlush = onMetaChange
    ? debounce({ delay: DEBOUNCE_CHANGES_MS }, () => {
        log.info(metaChanges.drain());
        onMetaChange();
      })
    : undefined;

  const watcher = watch(repoAbs, { recursive: true }, (_event, fileName) => {
    if (!fileName) return;

    const full = resolve(repoAbs, fileName);
    if (isStaticExcluded(full)) {
      // Metadata dir: repo-wide signal (e.g. CLI commit).
      if (debouncedMetaFlush) {
        metaChanges.add(fileName);
        debouncedMetaFlush();
      }
      return;
    }
    if (isDynamicExcluded(full)) return;

    pending.add(full);
    debouncedFlush();
  });

  watcher.on("error", (err) => log.error("Repository watch error:", err));

  const setExcludedPaths = (paths: string[]) => {
    // Replaces the dynamic set only; static excludes are untouched.
    dynamicExcluded = paths.map((p) => resolve(repoAbs, p));
    log.debug(
      `Watcher dynamic exclude set updated: ${dynamicExcluded.length} entries`
    );
  };

  return {
    close: () => {
      // A pending flush would report this repo's state after a switch.
      debouncedFlush.cancel();
      debouncedMetaFlush?.cancel();
      watcher.close();
    },
    setExcludedPaths,
  };
}
