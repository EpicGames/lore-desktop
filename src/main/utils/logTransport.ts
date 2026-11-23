// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { statSync, renameSync } from "node:fs";
import { join, parse } from "node:path";

import type log from "electron-log";

// Where rotation moves the full log: `main.log` -> `main.old.log`.
export function archivedLogPath(logPath: string): string {
  const { dir, name, ext } = parse(logPath);
  return join(dir, `${name}.old${ext}`);
}

// pid is unique among concurrent processes, so distinct per instance.
export function computeInstanceId(): string {
  return String(process.pid);
}

// Re-stat the real file every Nth line. electron-log counts only this process's
// writes, so concurrent instances never trip rotation; resetting forces a
// re-read of the on-disk size. Every Nth (not every line) keeps the cost low.
const RESYNC_EVERY = 100;

export function configureMainLog(logger: typeof log): string {
  const instanceId = computeInstanceId();
  logger.variables.instanceId = instanceId;

  const file = logger.transports.file;
  file.format =
    "[{instanceId}] [{y}-{m}-{d} {h}:{i}:{s}.{ms}] [{level}]{scope} {text}";

  // Re-check size before renaming so a loser of the rotation race skips
  // instead of clobbering the just-archived file.
  file.archiveLogFn = (f) => {
    const p = f.toString();
    try {
      if (statSync(p).size <= file.maxSize) return;
      renameSync(p, archivedLogPath(p));
    } catch {
      /* lost the race or file gone */
    }
  };

  let writes = 0;
  logger.transports.file = Object.assign(
    (message: Parameters<typeof file>[0]) => {
      if (writes++ % RESYNC_EVERY === 0) {
        (file.getFile(message) as unknown as { reset(): void }).reset();
      }
      file(message);
    },
    file
  );

  return instanceId;
}
