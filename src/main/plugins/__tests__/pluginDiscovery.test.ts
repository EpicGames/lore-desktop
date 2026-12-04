// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { mkdirSync, realpathSync, rmSync, writeFileSync } from "fs";
import os from "os";
import path from "path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { discoverPlugins, userRoot } from "../pluginDiscovery";

import type * as FsModuleNs from "fs";

type FsModule = typeof FsModuleNs;

// realpathSync.native is wrapped (not replaced), same as
// resolveInsideDirectory.test.ts, to simulate a VFS mount (SWFS, FUSE) that
// rejects the native call while the portable one keeps working.
vi.mock("fs", async (importOriginal) => {
  const actual = await importOriginal<FsModule>();
  const realpathSyncMock = vi.fn(
    actual.realpathSync
  ) as typeof actual.realpathSync & {
    native: typeof actual.realpathSync.native;
  };
  realpathSyncMock.native = vi.fn(actual.realpathSync.native);
  return { ...actual, realpathSync: realpathSyncMock };
});

let appData: string;

vi.mock("electron", () => ({
  app: {
    isPackaged: true,
    getPath: () => appData,
  },
}));

vi.mock("electron-log", () => {
  const fns = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };
  return { default: fns, ...fns };
});

const PLUGIN_PKG = JSON.stringify({
  name: "@urc/hello",
  plugin: { id: "@urc/hello" },
});

function seedUserPlugin(): string {
  const pluginDir = path.join(userRoot(), "@urc", "hello");
  mkdirSync(pluginDir, { recursive: true });
  writeFileSync(path.join(pluginDir, "package.json"), PLUGIN_PKG);
  return pluginDir;
}

describe("discoverPlugins (user root on a VFS mount)", () => {
  beforeEach(() => {
    appData = path.join(
      os.tmpdir(),
      `urc-plugin-discovery-${Date.now()}-${Math.random().toString(36).slice(2)}`
    );
  });

  afterEach(() => {
    rmSync(appData, { recursive: true, force: true });
    vi.mocked(realpathSync.native).mockReset();
  });

  it("still discovers a user plugin when the native realpath call rejects the mount", () => {
    const pluginDir = seedUserPlugin();
    vi.mocked(realpathSync.native).mockImplementation(() => {
      throw Object.assign(new Error("ENOENT"), { code: "ENOENT" });
    });

    const found = discoverPlugins();

    expect(found).toEqual([{ source: "user", path: realpathSync(pluginDir) }]);
  });

  it("discovers the same plugin normally when the native call works", () => {
    seedUserPlugin();

    const found = discoverPlugins();

    expect(found).toHaveLength(1);
    expect(found[0].source).toBe("user");
  });
});
