// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import fs from "fs";
import path from "path";

import type { Database as SQLiteDB } from "better-sqlite3";

export type BackupDb = Pick<SQLiteDB, "prepare">;

const AUTH_OBJECT_START = /"auth"\s*:\s*\{/g;
const REDACTED_AUTH = '"auth":"[redacted]"';

// Index just past the "}" closing the object whose body starts at `from`, or
// the end of the text when it is truncated before closing.
const endOfObject = (text: string, from: number): number => {
  let depth = 1;
  let inString = false;
  for (let i = from; i < text.length; i++) {
    const char = text[i];
    if (inString) {
      if (char === "\\") i++;
      else if (char === '"') inString = false;
    } else if (char === '"') {
      inString = true;
    } else if (char === "{") {
      depth++;
    } else if (char === "}" && --depth === 0) {
      return i + 1;
    }
  }
  return text.length;
};

// For a row too broken to parse. A quoted key inside a string value is
// escaped (\"auth\"), so the pattern only matches real keys.
const scrubAuthText = (text: string): string => {
  let scrubbed = "";
  let copiedUpTo = 0;
  for (const match of text.matchAll(AUTH_OBJECT_START)) {
    if (match.index < copiedUpTo) continue;
    scrubbed += text.slice(copiedUpTo, match.index) + REDACTED_AUTH;
    copiedUpTo = endOfObject(text, match.index + match[0].length);
  }
  return scrubbed + text.slice(copiedUpTo);
};

// The backup is meant to be attached to bug reports, so the persisted Lore
// tokens are left out, even from a row that does not parse.
const withoutAuth = (stored: string): string => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stored);
  } catch {
    return scrubAuthText(stored);
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return scrubAuthText(stored);
  }
  const { auth: _auth, ...rest } = parsed as Record<string, unknown>;
  return JSON.stringify(rest);
};

// The same state loadReduxState restores: the slice rows when there are any,
// else the pre-split row. The auth row still counts as slice storage, so an
// auth-only table backs up as {} rather than the frozen row, but its state is
// never selected.
const storedStateWithoutAuth = (db: BackupDb): string | null => {
  const slices = db
    .prepare(
      `SELECT slice, CASE WHEN slice = 'auth' THEN NULL ELSE state END AS state
       FROM redux_state_slices ORDER BY slice`
    )
    .all() as { slice: string; state: string | null }[];
  if (slices.length > 0) {
    const assembled = Object.create(null) as Record<string, unknown>;
    for (const row of slices) {
      if (row.slice === "auth" || row.state === null) continue;
      // json_valid on insert makes every row parse.
      assembled[row.slice] = JSON.parse(row.state);
    }
    return JSON.stringify(assembled);
  }

  const row = db.prepare("SELECT state FROM redux_state WHERE id = 0").get() as
    | { state?: string }
    | undefined;
  return row?.state ? withoutAuth(row.state) : null;
};

// Copies the stored state before the renderer's first save replaces it, so a
// state that failed to restore can still be inspected.
export const backupReduxState = (
  db: BackupDb,
  directory: string,
  now: Date = new Date()
): string | null => {
  const stored = storedStateWithoutAuth(db);
  if (stored === null) return null;

  const stamp = now.toISOString().replace(/[:.]/g, "-");
  const file = path.join(directory, `redux_state.backup-${stamp}.json`);
  // "wx": never overwrite an earlier backup.
  fs.writeFileSync(file, stored, { flag: "wx", mode: 0o600 });
  pruneReduxStateBackups(directory, now.getTime());
  return file;
};

// Each failed restore writes a full copy of the saved state. A run of failed
// starts writes near-default copies, so the count alone would push out the one
// with the user's real state: a backup must also be old to be removed.
export const MAX_REDUX_STATE_BACKUPS = 5;
export const REDUX_STATE_BACKUP_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

const BACKUP_NAME = /^redux_state\.backup-.+\.json$/;

export const pruneReduxStateBackups = (
  directory: string,
  now = Date.now()
): void => {
  let names: string[];
  try {
    names = fs.readdirSync(directory).filter((name) => BACKUP_NAME.test(name));
  } catch {
    return;
  }
  // The ISO timestamp in the name sorts in time order.
  names.sort();
  for (const name of names.slice(0, -MAX_REDUX_STATE_BACKUPS)) {
    const file = path.join(directory, name);
    try {
      if (now - fs.statSync(file).mtimeMs < REDUX_STATE_BACKUP_MAX_AGE_MS) {
        continue;
      }
      fs.unlinkSync(file);
    } catch {
      // Best effort: a backup that cannot be removed is left.
    }
  }
};
