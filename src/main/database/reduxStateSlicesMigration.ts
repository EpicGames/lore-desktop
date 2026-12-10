// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { PERSISTED_SLICE_KEYS } from "@shared/reduxStateSlices";

interface SliceMigrationDb {
  prepare(sql: string): {
    run(...args: unknown[]): unknown;
    get(...args: unknown[]): unknown;
  };
  transaction(fn: () => void): { immediate(): void };
}

// Splits the single saved row into slice rows on the first run after upgrade.
// Row 0 is left as it was, so a downgraded build still restores from it.
// IMMEDIATE takes the write lock before the emptiness check: under WAL a
// deferred read that later writes fails with SQLITE_BUSY_SNAPSHOT when
// another instance split first, instead of waiting out busy_timeout.
export function splitReduxStateIntoSlices(db: SliceMigrationDb): void {
  db.transaction(() => {
    if (db.prepare("SELECT 1 FROM redux_state_slices LIMIT 1").get()) return;
    const row = db
      .prepare("SELECT state FROM redux_state WHERE id = 0")
      .get() as { state?: string } | undefined;
    if (!row?.state) return;

    let saved: unknown;
    try {
      saved = JSON.parse(row.state);
    } catch {
      // Left for loadReduxState's row-0 fallback, so the renderer's failed
      // restore still backs up what is there.
      return;
    }
    if (!saved || typeof saved !== "object" || Array.isArray(saved)) return;

    const insert = db.prepare(
      `INSERT INTO redux_state_slices (slice, state) VALUES (?, json(?))
       ON CONFLICT(slice) DO NOTHING`
    );
    const state = saved as Record<string, unknown>;
    for (const key of PERSISTED_SLICE_KEYS) {
      if (!Object.hasOwn(state, key) || state[key] === undefined) continue;
      insert.run(key, JSON.stringify(state[key]));
    }
  }).immediate();
}
