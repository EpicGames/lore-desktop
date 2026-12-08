// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import * as nodeFs from "node:fs";
import { basename, join, parse } from "node:path";

type JournalFs = Pick<
  typeof nodeFs,
  | "appendFileSync"
  | "statSync"
  | "renameSync"
  | "rmSync"
  | "existsSync"
  | "mkdirSync"
>;

type PruneFs = Pick<typeof nodeFs, "readdirSync" | "statSync" | "rmSync">;

const INSTANCE_JOURNAL = /^diagnostics-(\d+)(\.old)?\.jsonl$/;

// One file per process, so two running instances never rotate each other's journal.
export function journalFileNameFor(pid: number): string {
  return `diagnostics-${pid}.jsonl`;
}

function oldFileNameOf(fileName: string): string {
  const { name, ext } = parse(fileName);
  return `${name}.old${ext}`;
}

// Best effort: a journal that cannot be listed, statted or removed is left alone.
export function pruneJournals(
  dir: string,
  keepFileName: string,
  keep = 5,
  fs: PruneFs = nodeFs
): void {
  try {
    const protectedNames = new Set([keepFileName, oldFileNameOf(keepFileName)]);
    const instances = new Map<string, { files: string[]; mtimeMs: number }>();
    for (const entry of fs.readdirSync(dir)) {
      const name = String(entry);
      const match = INSTANCE_JOURNAL.exec(name);
      if (!match || protectedNames.has(name)) continue;
      let mtimeMs: number;
      try {
        mtimeMs = fs.statSync(join(dir, name)).mtimeMs;
      } catch {
        continue;
      }
      const instance = instances.get(match[1]) ?? { files: [], mtimeMs };
      instance.files.push(name);
      instance.mtimeMs = Math.max(instance.mtimeMs, mtimeMs);
      instances.set(match[1], instance);
    }
    const stale = [...instances.values()]
      .sort((a, b) => b.mtimeMs - a.mtimeMs)
      .slice(Math.max(0, keep));
    for (const { files } of stale) {
      for (const name of files) {
        try {
          fs.rmSync(join(dir, name), { force: true });
        } catch {
          // Another instance may hold it open on Windows; try again next start.
        }
      }
    }
  } catch {
    // Pruning is housekeeping; it must never stop the journal from opening.
  }
}

export interface Journal {
  append(entry: object): void;
  flushSync(): void;
  close(): void;
  droppedCount(): number;
}

export function createJournal(opts: {
  dir: string;
  fileName?: string;
  maxBytes?: number;
  maxBuffered?: number;
  flushIntervalMs?: number;
  fs?: JournalFs;
  now?: () => number;
  onError?: (err: unknown) => void;
}): Journal {
  const fileName = opts.fileName ?? "diagnostics.jsonl";
  if (
    fileName === "" ||
    fileName === "." ||
    fileName === ".." ||
    fileName.includes("/") ||
    fileName.includes("\\") ||
    basename(fileName) !== fileName
  ) {
    throw new TypeError(`Invalid journal file name: ${fileName}`);
  }
  const maxBytes = opts.maxBytes ?? 10 * 1024 * 1024;
  const maxBuffered = opts.maxBuffered ?? 1000;
  const flushIntervalMs = opts.flushIntervalMs ?? 1000;
  const fs = opts.fs ?? nodeFs;
  const now = opts.now ?? Date.now;

  const filePath = join(opts.dir, fileName);
  const oldPath = join(opts.dir, oldFileNameOf(fileName));

  let buffer: object[] = [];
  let pendingDrops = 0;
  let totalDrops = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let dirReady = false;
  let closed = false;

  // onError is caller code; a throwing handler must not break the no-throw contract.
  function reportError(err: unknown): void {
    try {
      opts.onError?.(err);
    } catch {
      // Nowhere left to report it.
    }
  }

  function countDrop(): void {
    pendingDrops++;
    totalDrops++;
  }

  function clearTimer(): void {
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
  }

  function currentSize(): number {
    return fs.existsSync(filePath) ? fs.statSync(filePath).size : 0;
  }

  function rotateIfNeeded(batchBytes: number): void {
    const size = currentSize();
    // An empty or missing file has nothing to archive, even if one batch alone exceeds the cap.
    if (size === 0 || size + batchBytes <= maxBytes) return;
    fs.rmSync(oldPath, { force: true });
    fs.renameSync(filePath, oldPath);
  }

  function flushSync(): void {
    try {
      flushBatch();
    } catch (err) {
      // Covers injected now/fs misbehaving outside the write itself.
      reportError(err);
    }
  }

  function flushBatch(): void {
    clearTimer();
    const entries = buffer;
    buffer = [];

    const lines: string[] = [];
    for (const entry of entries) {
      try {
        const line = JSON.stringify(entry);
        if (typeof line === "string") lines.push(line + "\n");
        else countDrop();
      } catch {
        countDrop();
      }
    }
    if (pendingDrops > 0) {
      lines.unshift(
        JSON.stringify({
          kind: "journalDrop",
          schemaVersion: 1,
          timestamp: new Date(now()).toISOString(),
          dropped: pendingDrops,
        }) + "\n"
      );
      pendingDrops = 0;
    }
    if (lines.length === 0) return;

    const batch = lines.join("");
    try {
      if (!dirReady) {
        fs.mkdirSync(opts.dir, { recursive: true });
        dirReady = true;
      }
      rotateIfNeeded(Buffer.byteLength(batch));
      fs.appendFileSync(filePath, batch);
    } catch (err) {
      reportError(err);
    }
  }

  function append(entry: object): void {
    if (closed) return;
    if (buffer.length >= maxBuffered) {
      buffer.shift();
      countDrop();
    }
    buffer.push(entry);
    if (timer === undefined) {
      // A macrotask, not a microtask, so a burst of appends lands in one batch.
      timer = setTimeout(() => {
        timer = undefined;
        flushSync();
      }, flushIntervalMs);
      timer.unref?.();
    }
  }

  return {
    append,
    flushSync,
    close(): void {
      if (closed) return;
      clearTimer();
      flushSync();
      closed = true;
    },
    droppedCount: () => totalDrops,
  };
}
