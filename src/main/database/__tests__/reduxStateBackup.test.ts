// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import fs from "fs";
import os from "os";
import path from "path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { backupReduxState, type BackupDb } from "../reduxStateBackup";

const NOW = new Date("2026-11-16T09:30:15.123Z");
const BACKUP_NAME = "redux_state.backup-2026-11-16T09-30-15-123Z.json";

const fakeDb = (row: { state?: string } | undefined) => {
  const prepare = vi.fn().mockReturnValue({ get: vi.fn(() => row) });
  return { db: { prepare } as unknown as BackupDb, prepare };
};

let directory: string;

beforeEach(() => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), "redux-backup-"));
});

afterEach(() => {
  fs.rmSync(directory, { recursive: true, force: true });
});

describe("backupReduxState", () => {
  it("writes the stored row to a timestamped file, without the auth tokens", () => {
    const { db, prepare } = fakeDb({
      state: JSON.stringify({
        auth: { list: { remote: "secret-token" } },
        repositories: { favorites: 42 },
      }),
    });

    const file = backupReduxState(db, directory, NOW);

    expect(prepare).toHaveBeenCalledWith(
      "SELECT state FROM redux_state WHERE id = 0"
    );
    expect(file).toBe(path.join(directory, BACKUP_NAME));
    expect(JSON.parse(fs.readFileSync(file!, "utf8"))).toEqual({
      repositories: { favorites: 42 },
    });
  });

  it("keeps a row that does not parse, with its auth object removed", () => {
    const { db } = fakeDb({
      state:
        '{"global":{},"auth":{"list":{"a":"tok-1","b":"t}k\\"2"}},"repositories":{"list":',
    });

    const file = backupReduxState(db, directory, NOW);

    expect(fs.readFileSync(file!, "utf8")).toBe(
      '{"global":{},"auth":"[redacted]","repositories":{"list":'
    );
  });

  it("removes the auth object when the row is truncated inside it", () => {
    const { db } = fakeDb({
      state: '{"global":{},"auth":{"list":{"a":"tok-1","b":"tok',
    });

    const file = backupReduxState(db, directory, NOW);

    expect(fs.readFileSync(file!, "utf8")).toBe(
      '{"global":{},"auth":"[redacted]"'
    );
  });

  it("leaves an escaped auth key inside a string value alone", () => {
    const stored = '{"revisions":{"m":"see \\"auth\\": {x}"},"broken":';
    const { db } = fakeDb({ state: stored });

    const file = backupReduxState(db, directory, NOW);

    expect(fs.readFileSync(file!, "utf8")).toBe(stored);
  });

  it.skipIf(process.platform === "win32")(
    "is readable by the owner only",
    () => {
      const file = backupReduxState(fakeDb({ state: "{}" }).db, directory, NOW);

      expect(fs.statSync(file!).mode & 0o777).toBe(0o600);
    }
  );

  it("writes nothing when no state is stored", () => {
    const { db } = fakeDb(undefined);

    expect(backupReduxState(db, directory, NOW)).toBeNull();
    expect(fs.readdirSync(directory)).toEqual([]);
  });

  it("never overwrites an earlier backup", () => {
    backupReduxState(fakeDb({ state: '{"first":1}' }).db, directory, NOW);

    expect(() =>
      backupReduxState(fakeDb({ state: '{"second":2}' }).db, directory, NOW)
    ).toThrow(/EEXIST/);
    expect(fs.readFileSync(path.join(directory, BACKUP_NAME), "utf8")).toBe(
      '{"first":1}'
    );
  });
});
