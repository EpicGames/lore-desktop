// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it, vi, beforeEach } from "vitest";

vi.mock("../../database/database", () => ({
  getDatabase: () => fakeDb,
}));

vi.mock("electron-log", () => {
  const fns = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  };
  return {
    default: fns,
    ...fns,
  };
});

// Fake DB that records SQL calls and returns configured results
let fakeDb: {
  prepare: (sql: string) => {
    run: (...args: unknown[]) => unknown;
    get: (arg: unknown) => Record<string, unknown> | undefined;
    all: () => Record<string, unknown>[];
  };
};

const recordedSql: { sql: string; args: unknown[] }[] = [];

beforeEach(() => {
  recordedSql.length = 0;
  fakeDb = {
    prepare: (sql: string) => ({
      run: (...args: unknown[]) => {
        recordedSql.push({ sql, args });
        return undefined;
      },
      get: (arg: unknown) => {
        recordedSql.push({ sql: "", args: [arg] });
        return undefined;
      },
      all: () => {
        recordedSql.push({ sql: "", args: [] });
        return [];
      },
    }),
  };
});

// Import AFTER mocks are registered
const {
  upsertPlugin,
  markMissing,
  setUserDisabled,
  deletePlugin,
  getAll,
  getById,
} = await import("../pluginRegistryRepo");

describe("pluginRegistryRepo", () => {
  describe("upsertPlugin", () => {
    it("does not include user_disabled in INSERT column list", () => {
      recordedSql.length = 0;
      upsertPlugin({
        id: "test-plugin",
        source: "bundled",
        path: "/path/to/plugin",
        manifest: {
          name: "Test Plugin",
          version: "1.0.0",
          enginesLore: "^1.0.0",
        },
      });

      expect(recordedSql).toHaveLength(1);
      const sql = recordedSql[0].sql;
      expect(sql).toContain("INSERT INTO plugin_registry");
      expect(sql).not.toMatch(
        /INSERT INTO plugin_registry \([^)]*user_disabled[^)]*\)/
      );
    });

    it("does not include user_disabled in ON CONFLICT UPDATE clause", () => {
      recordedSql.length = 0;
      upsertPlugin({
        id: "test-plugin",
        source: "bundled",
        path: "/path/to/plugin",
        manifest: {
          name: "Test Plugin",
          version: "1.0.0",
          enginesLore: "^1.0.0",
        },
      });

      expect(recordedSql).toHaveLength(1);
      const sql = recordedSql[0].sql;
      const updateMatch = sql.match(/DO UPDATE SET([^-]*)/);
      expect(updateMatch).toBeTruthy();
      if (updateMatch) {
        expect(updateMatch[1]).not.toContain("user_disabled");
      }
    });

    it("binds enabled=1 when enabled is undefined", () => {
      recordedSql.length = 0;
      upsertPlugin({
        id: "test-plugin",
        source: "bundled",
        path: "/path/to/plugin",
        manifest: {
          name: "Test Plugin",
          version: "1.0.0",
          enginesLore: "^1.0.0",
        },
      });

      expect(recordedSql).toHaveLength(1);
      // enabled is the 7th parameter (after id, source, path, version, engines_urc, trust)
      expect(recordedSql[0].args[6]).toBe(1);
    });

    it("binds enabled=0 when enabled is false", () => {
      recordedSql.length = 0;
      upsertPlugin({
        id: "test-plugin",
        source: "bundled",
        path: "/path/to/plugin",
        manifest: {
          name: "Test Plugin",
          version: "1.0.0",
          enginesLore: "^1.0.0",
        },
        enabled: false,
      });

      expect(recordedSql).toHaveLength(1);
      expect(recordedSql[0].args[6]).toBe(0);
    });
  });

  describe("markMissing", () => {
    it("does not touch user_disabled when marking plugins missing", () => {
      recordedSql.length = 0;
      markMissing(["id1", "id2"]);

      expect(recordedSql).toHaveLength(1);
      const sql = recordedSql[0].sql;
      expect(sql).toContain("UPDATE plugin_registry SET enabled = 0");
      expect(sql).not.toContain("user_disabled");
    });

    it("marks all plugins disabled when given empty array", () => {
      recordedSql.length = 0;
      markMissing([]);

      expect(recordedSql).toHaveLength(1);
      const sql = recordedSql[0].sql;
      expect(sql).toBe("UPDATE plugin_registry SET enabled = 0");
    });
  });

  describe("setUserDisabled", () => {
    it("updates user_disabled to 1 when true", () => {
      recordedSql.length = 0;
      setUserDisabled("test-id", true);

      expect(recordedSql).toHaveLength(1);
      const sql = recordedSql[0].sql;
      expect(sql).toContain("UPDATE plugin_registry SET user_disabled = ?");
      expect(sql).toContain("updated_at = ?");
      expect(sql).toContain("WHERE id = ?");
      expect(recordedSql[0].args[0]).toBe(1);
      expect(recordedSql[0].args[2]).toBe("test-id");
    });

    it("updates user_disabled to 0 when false", () => {
      recordedSql.length = 0;
      setUserDisabled("test-id", false);

      expect(recordedSql).toHaveLength(1);
      const sql = recordedSql[0].sql;
      expect(sql).toContain("UPDATE plugin_registry SET user_disabled = ?");
      expect(recordedSql[0].args[0]).toBe(0);
      expect(recordedSql[0].args[2]).toBe("test-id");
    });
  });

  describe("deletePlugin", () => {
    it("runs DELETE FROM plugin_registry WHERE id = ?", () => {
      recordedSql.length = 0;
      deletePlugin("test-id");

      expect(recordedSql).toHaveLength(1);
      const sql = recordedSql[0].sql;
      expect(sql).toBe("DELETE FROM plugin_registry WHERE id = ?");
      expect(recordedSql[0].args[0]).toBe("test-id");
    });
  });

  describe("getAll", () => {
    it("maps user_disabled=1 to userDisabled=true", () => {
      fakeDb.prepare = () => ({
        run: () => undefined,
        get: () => undefined,
        all: () => [
          {
            id: "test",
            source: "bundled",
            path: "/path",
            version: "1.0.0",
            engines_urc: "^1.0.0",
            trust: null,
            enabled: 1,
            user_disabled: 1,
            installed_at: 1000,
            updated_at: 2000,
            manifest_json:
              '{"name":"Test","version":"1.0.0","enginesLore":"^1.0.0"}',
            error: null,
          },
        ],
      });

      const result = getAll();
      expect(result).toHaveLength(1);
      expect(result[0].userDisabled).toBe(true);
    });

    it("maps user_disabled=0 to userDisabled=false", () => {
      fakeDb.prepare = () => ({
        run: () => undefined,
        get: () => undefined,
        all: () => [
          {
            id: "test",
            source: "bundled",
            path: "/path",
            version: "1.0.0",
            engines_urc: "^1.0.0",
            trust: null,
            enabled: 1,
            user_disabled: 0,
            installed_at: 1000,
            updated_at: 2000,
            manifest_json:
              '{"name":"Test","version":"1.0.0","enginesLore":"^1.0.0"}',
            error: null,
          },
        ],
      });

      const result = getAll();
      expect(result).toHaveLength(1);
      expect(result[0].userDisabled).toBe(false);
    });

    it("parses manifest_json and maps engines_urc to enginesLore", () => {
      fakeDb.prepare = () => ({
        run: () => undefined,
        get: () => undefined,
        all: () => [
          {
            id: "test",
            source: "bundled",
            path: "/path",
            version: "1.0.0",
            engines_urc: "^1.0.0",
            trust: null,
            enabled: 1,
            user_disabled: 0,
            installed_at: 1000,
            updated_at: 2000,
            manifest_json:
              '{"name":"Test","version":"1.0.0","enginesLore":"^1.0.0"}',
            error: null,
          },
        ],
      });

      const result = getAll();
      expect(result[0].enginesLore).toBe("^1.0.0");
      expect(result[0].manifest.name).toBe("Test");
    });
  });

  describe("getById", () => {
    it("returns null when get yields undefined", () => {
      fakeDb.prepare = () => ({
        run: () => undefined,
        get: () => undefined,
        all: () => [],
      });

      const result = getById("nonexistent");
      expect(result).toBe(null);
    });

    it("returns mapped record when row exists", () => {
      fakeDb.prepare = () => ({
        run: () => undefined,
        get: () => ({
          id: "test",
          source: "bundled",
          path: "/path",
          version: "1.0.0",
          engines_urc: "^1.0.0",
          trust: null,
          enabled: 1,
          user_disabled: 1,
          installed_at: 1000,
          updated_at: 2000,
          manifest_json:
            '{"name":"Test","version":"1.0.0","enginesLore":"^1.0.0"}',
          error: null,
        }),
        all: () => [],
      });

      const result = getById("test");
      expect(result).not.toBeNull();
      expect(result!.id).toBe("test");
      expect(result!.userDisabled).toBe(true);
    });
  });
});
