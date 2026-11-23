// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type { MigrationDb } from "./pluginRegistryMigrations";

// The admitted folder's device and inode, as decimal strings because inode
// numbers can exceed 2^53. CREATE TABLE IF NOT EXISTS skips databases created
// before these columns, whose rows stay NULL until backfilled.
export function ensureKnownRepositoryIdentityColumns(db: MigrationDb): void {
  const columns = db.pragma("table_info(known_repositories)") as Array<{
    name: string;
  }>;
  for (const column of ["dev", "ino"]) {
    if (!columns.some((col) => col.name === column)) {
      addColumnUnlessRaced(db, column);
    }
  }
}

// Another instance opening the same old database can add the column between
// the table_info read and this ALTER; its column is the one we wanted.
function addColumnUnlessRaced(db: MigrationDb, column: string): void {
  try {
    db.prepare(
      `ALTER TABLE known_repositories ADD COLUMN ${column} TEXT`
    ).run();
  } catch (error) {
    if (!/duplicate column name/i.test(String((error as Error)?.message))) {
      throw error;
    }
  }
}
