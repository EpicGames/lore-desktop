// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import fs from "fs";
import os from "os";
import path from "path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getDatabase, saveReduxStateSlices, setupDatabase } from "../database";
import {
  MAX_REDUX_STATE_BACKUPS,
  REDUX_STATE_BACKUP_MAX_AGE_MS,
  backupReduxState,
  type BackupDb,
} from "../reduxStateBackup";

const { userData } = vi.hoisted(() => ({ userData: { dir: "" } }));

vi.mock("electron", () => ({
  app: { getPath: () => userData.dir },
}));

vi.mock("electron-log", () => ({
  default: { info: vi.fn(), debug: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

const NOW = new Date("2026-11-16T09:30:15.123Z");
const BACKUP_NAME = "redux_state.backup-2026-11-16T09-30-15-123Z.json";

// No slice rows, so these exercise the pre-split row the backup falls back to.
const fakeDb = (row: { state?: string } | undefined) => {
  const prepare = vi
    .fn()
    .mockReturnValue({ get: vi.fn(() => row), all: vi.fn(() => []) });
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

describe("backupReduxState from slice rows", () => {
  const SAVED = {
    global: { migrationVersion: 8 },
    auth: { list: { "https://lore.example": "secret-token" } },
    branches: { list: {} },
    users: { list: { u1: { name: "Ada" } } },
    servers: { list: [], repositoriesCache: {} },
    repositories: {
      list: {},
      lastLoadedRepositoryHash: "",
      repoLastUpdated: {},
    },
    repositoryView: { byRepositoryPath: {} },
    pendingViewApply: null,
  };
  const { auth: _auth, ...withoutAuth } = SAVED;

  beforeEach(() => {
    userData.dir = directory;
    setupDatabase();
  });

  afterEach(() => {
    getDatabase().close();
  });

  const readBackup = (file: string | null) => fs.readFileSync(file!, "utf8");

  it("f26999-6: contains the full saved state, minus auth", () => {
    saveReduxStateSlices(SAVED);

    const file = backupReduxState(getDatabase(), directory, NOW);

    expect(file).toBe(path.join(directory, BACKUP_NAME));
    expect(JSON.parse(readBackup(file))).toEqual(withoutAuth);
    expect(readBackup(file)).not.toContain("secret-token");
  });

  it("f26999-6: reflects the latest save of each slice", () => {
    saveReduxStateSlices(SAVED);
    saveReduxStateSlices({ users: { list: {} } });

    const file = backupReduxState(getDatabase(), directory, NOW);

    expect(JSON.parse(readBackup(file))).toEqual({
      ...withoutAuth,
      users: { list: {} },
    });
  });

  it("f26999-6: falls back to the single row, minus auth, before any slice is saved", () => {
    getDatabase()
      .prepare("INSERT INTO redux_state (id, state) VALUES (0, json(?))")
      .run(JSON.stringify(SAVED));

    const file = backupReduxState(getDatabase(), directory, NOW);

    expect(JSON.parse(readBackup(file))).toEqual(withoutAuth);
  });

  // Load treats any slice row as authoritative, so the backup must too, even
  // when the only row is the one it leaves out.
  it("f26999-6: backs up {} from auth-only slices, ignoring a legacy single row", () => {
    getDatabase()
      .prepare("INSERT INTO redux_state (id, state) VALUES (0, json(?))")
      .run(JSON.stringify(SAVED));
    saveReduxStateSlices({ auth: SAVED.auth });

    const file = backupReduxState(getDatabase(), directory, NOW);

    expect(readBackup(file)).toBe("{}");
  });

  it("f26999-6: backs up {} from auth-only slices with no single row", () => {
    saveReduxStateSlices({ auth: SAVED.auth });

    const file = backupReduxState(getDatabase(), directory, NOW);

    expect(readBackup(file)).toBe("{}");
  });

  it("f26999-6: writes nothing when no state is saved", () => {
    expect(backupReduxState(getDatabase(), directory, NOW)).toBeNull();
    expect(
      fs.readdirSync(directory).filter((name) => name.startsWith("redux_state"))
    ).toEqual([]);
  });
});

describe("backupReduxState pruning", () => {
  const { db } = fakeDb({ state: "{}" });
  const backupNames = () =>
    fs
      .readdirSync(directory)
      .filter((name) => name.startsWith("redux_state.backup-"))
      .sort();
  const writeBackups = (count: number, ageMs: number) => {
    for (let i = 0; i < count; i++) {
      const file = backupReduxState(
        db,
        directory,
        new Date(NOW.getTime() + i * 1000)
      )!;
      const when = (NOW.getTime() - ageMs) / 1000;
      fs.utimesSync(file, when, when);
    }
  };
  const nameAt = (offsetSeconds: number) =>
    `redux_state.backup-${new Date(NOW.getTime() + offsetSeconds * 1000)
      .toISOString()
      .replace(/[:.]/g, "-")}.json`;

  it("removes backups that are both outside the newest and old", () => {
    const total = MAX_REDUX_STATE_BACKUPS + 3;
    writeBackups(total, REDUX_STATE_BACKUP_MAX_AGE_MS + 60_000);
    fs.writeFileSync(path.join(directory, "unrelated.json"), "{}");

    backupReduxState(db, directory, new Date(NOW.getTime() + total * 1000));

    const backups = backupNames();
    expect(backups).toHaveLength(MAX_REDUX_STATE_BACKUPS);
    expect(backups.at(-1)).toBe(nameAt(total));
    expect(fs.existsSync(path.join(directory, "unrelated.json"))).toBe(true);
  });

  it("keeps a recent backup however many newer ones a run of failed starts wrote", () => {
    const total = MAX_REDUX_STATE_BACKUPS + 3;
    writeBackups(total, 0);

    backupReduxState(db, directory, new Date(NOW.getTime() + total * 1000));

    const backups = backupNames();
    expect(backups).toHaveLength(total + 1);
    expect(backups[0]).toBe(nameAt(0));
  });
});
