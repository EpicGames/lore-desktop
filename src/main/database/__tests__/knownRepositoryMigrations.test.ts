// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it, vi } from "vitest";

import { ensureKnownRepositoryIdentityColumns } from "../knownRepositoryMigrations";

import type { MigrationDb } from "../pluginRegistryMigrations";

function fakeDb(columns: string[]) {
  const run = vi.fn();
  const db: MigrationDb = {
    pragma: vi.fn(() => columns.map((name) => ({ name }))),
    prepare: vi.fn(() => ({ run })),
  };
  return { db, run };
}

describe("ensureKnownRepositoryIdentityColumns", () => {
  it("adds dev and ino to a table created before them", () => {
    const { db, run } = fakeDb(["key", "path", "source", "added_at"]);

    ensureKnownRepositoryIdentityColumns(db);

    expect(db.prepare).toHaveBeenCalledWith(
      "ALTER TABLE known_repositories ADD COLUMN dev TEXT"
    );
    expect(db.prepare).toHaveBeenCalledWith(
      "ALTER TABLE known_repositories ADD COLUMN ino TEXT"
    );
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("continues when another instance added a column first", () => {
    const { db, run } = fakeDb(["key", "path", "source", "added_at"]);
    run.mockImplementationOnce(() => {
      throw new Error("duplicate column name: dev");
    });

    expect(() => ensureKnownRepositoryIdentityColumns(db)).not.toThrow();
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("rethrows any other ALTER failure", () => {
    const { db, run } = fakeDb(["key", "path", "source", "added_at"]);
    run.mockImplementationOnce(() => {
      throw new Error("database is locked");
    });

    expect(() => ensureKnownRepositoryIdentityColumns(db)).toThrow(
      "database is locked"
    );
  });

  it("does nothing when both columns exist", () => {
    const { db } = fakeDb(["key", "path", "source", "added_at", "dev", "ino"]);

    ensureKnownRepositoryIdentityColumns(db);

    expect(db.prepare).not.toHaveBeenCalled();
  });
});
