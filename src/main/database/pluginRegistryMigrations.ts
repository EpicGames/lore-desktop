// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Minimal slice of better-sqlite3's Database used by the migration, so tests can pass a recorder.
export interface MigrationDb {
  pragma(sql: string): unknown;
  prepare(sql: string): { run(...args: unknown[]): unknown };
}

export function ensurePluginRegistryUserDisabledColumn(db: MigrationDb): void {
  // CREATE TABLE IF NOT EXISTS skips databases created before the column existed.
  const columns = db.pragma("table_info(plugin_registry)") as Array<{
    name: string;
  }>;
  if (!columns.some((col) => col.name === "user_disabled")) {
    db.prepare(
      "ALTER TABLE plugin_registry ADD COLUMN user_disabled INTEGER NOT NULL DEFAULT 0"
    ).run();
  }
}
