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

// Copies the stored row before the renderer's first save replaces it, so a
// state that failed to restore can still be inspected.
export const backupReduxState = (
  db: BackupDb,
  directory: string,
  now: Date = new Date()
): string | null => {
  const row = db.prepare("SELECT state FROM redux_state WHERE id = 0").get() as
    | { state?: string }
    | undefined;

  if (!row?.state) return null;

  const stamp = now.toISOString().replace(/[:.]/g, "-");
  const file = path.join(directory, `redux_state.backup-${stamp}.json`);
  // "wx": never overwrite an earlier backup.
  fs.writeFileSync(file, withoutAuth(row.state), { flag: "wx", mode: 0o600 });
  return file;
};
