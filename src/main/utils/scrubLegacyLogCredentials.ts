// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  closeSync,
  existsSync,
  fstatSync,
  openSync,
  readSync,
  statSync,
  writeFileSync,
  writeSync,
} from "node:fs";

import log from "electron-log";

import { isCredentialKey, REDACTED_VALUE } from "./credentialKey";
import { archivedLogPath } from "./logTransport";

// Bump the suffix to rerun the scrub on every install after widening it.
export const LOG_SCRUB_MARKER = "log-credential-scrub-v1";

// Runs synchronously at startup; electron-log rotates at 1 MB, so anything far
// past that is not a file this needs to read.
const MAX_SCRUB_FILE_BYTES = 16 * 1024 ** 2;

// Files are decoded as latin1 (one char per byte), so a string offset is a
// file offset and every untouched byte stays exactly as it was, even invalid
// UTF-8. The UTF-8 `…` that summarizeArgs appends on truncation therefore
// appears as its three bytes.
const TRUNCATION_MARKER = "\u00e2\u0080\u00a6(truncated)";

// A JSON `"key":"value"` pair. The value runs to its closing quote, or to the
// truncation marker when summarizeArgs cut the line inside the value (a cut
// can split an escape, leaving a lone `\`). The key is capped: unbounded, a
// long string of escaped quotes (the auto-updater logs HTML error pages that
// way) makes every quote rescan to its end, quadratic in the line length.
const STRING_PAIR = new RegExp(
  String.raw`"((?:[^"\\\r\n]|\\.){0,100})"([ \t]*:[ \t]*)"((?:[^"\\\r\n]|\\.)*?)(?="|\\?` +
    TRUNCATION_MARKER.replace(/[()]/g, "\\$&") +
    ")",
  "g"
);

const MASK_CHAR = "*";

function decodeJsonKey(raw: string): string {
  try {
    return JSON.parse(`"${raw}"`) as string;
  } catch {
    return raw;
  }
}

function isAlreadyRedacted(value: string): boolean {
  return value === REDACTED_VALUE || /^\**$/.test(value);
}

// Offsets of the credential values in text, so they can be overwritten in place.
export function findCredentialValues(
  text: string
): Array<{ start: number; length: number }> {
  const ranges: Array<{ start: number; length: number }> = [];
  for (const match of text.matchAll(STRING_PAIR)) {
    const [pair, key, , value] = match;
    if (!isCredentialKey(decodeJsonKey(key)) || isAlreadyRedacted(value)) {
      continue;
    }
    ranges.push({
      start: match.index + pair.length - value.length,
      length: value.length,
    });
  }
  return ranges;
}

// writeSync may write fewer bytes than asked; a partial mask that still counted
// as done would leave the secret's tail behind the completion marker.
function writeFully(fd: number, bytes: Buffer, position: number): void {
  let written = 0;
  while (written < bytes.length) {
    const n = writeSync(
      fd,
      bytes,
      written,
      bytes.length - written,
      position + written
    );
    if (n <= 0) throw new Error("short write while masking a credential");
    written += n;
  }
}

type FileOutcome =
  | { status: "missing" | "unchanged" | "redacted" }
  | { status: "oversize"; size: number }
  | { status: "failed"; error: unknown };

// Overwrites each secret in place with as many `*`, through one descriptor:
// nothing moves, so a line another instance (possibly an old build, which no
// lock can coordinate with) appends meanwhile is kept, and a rotation renaming
// the file under us still leaves reads and writes on the same inode.
function scrubFile(file: string, maxBytes: number): FileOutcome {
  let fd: number | undefined;
  try {
    try {
      if (!statSync(file).isFile()) return { status: "missing" };
      fd = openSync(file, "r+");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return { status: "missing" };
      }
      throw error;
    }
    const size = fstatSync(fd).size;
    if (size > maxBytes) return { status: "oversize", size };

    const buffer = Buffer.alloc(size);
    let read = 0;
    while (read < size) {
      const n = readSync(fd, buffer, read, size - read, read);
      if (n === 0) break;
      read += n;
    }
    const ranges = findCredentialValues(buffer.toString("latin1", 0, read));
    if (ranges.length === 0) return { status: "unchanged" };

    for (const { start, length } of ranges) {
      writeFully(fd, Buffer.from(MASK_CHAR.repeat(length), "latin1"), start);
    }
    return { status: "redacted" };
  } catch (error) {
    return { status: "failed", error };
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

// Older builds logged failed Lore commands' arguments unredacted, writing
// API keys into main.log, which "Open logs" invites users to attach to bug
// reports. Masks those values once per install; never throws.
export function scrubLegacyLogCredentials({
  mainLogPath,
  markerPath,
  maxBytes = MAX_SCRUB_FILE_BYTES,
}: {
  mainLogPath: string;
  markerPath: string;
  maxBytes?: number;
}): void {
  try {
    if (existsSync(markerPath)) return;

    let complete = true;
    for (const file of [mainLogPath, archivedLogPath(mainLogPath)]) {
      const outcome = scrubFile(file, maxBytes);
      switch (outcome.status) {
        case "redacted":
          log.info(`Redacted credentials left by an older build in ${file}`);
          break;
        case "oversize":
          log.warn(
            `Skipped credential scrub of ${file}: ${outcome.size} bytes exceeds ${maxBytes}`
          );
          break;
        case "failed":
          complete = false;
          log.warn(`Credential scrub of ${file} failed:`, outcome.error);
          break;
      }
    }

    // Left unset after a transient failure so the next startup retries.
    if (complete) writeFileSync(markerPath, "");
  } catch (error) {
    log.warn("Credential scrub of app logs failed:", error);
  }
}
