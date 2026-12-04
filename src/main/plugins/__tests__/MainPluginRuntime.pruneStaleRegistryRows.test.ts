// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from "fs";
import os from "os";
import path from "path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MainPluginRuntime } from "../MainPluginRuntime";
import { deletePlugin, getAll } from "../pluginRegistryRepo";

import type { MainPluginRuntimeDeps } from "../MainPluginRuntime";
import type { PluginRegistryRecord } from "../pluginRegistryRepo";

vi.mock("electron-log", () => {
  const fns = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };
  return { default: fns, ...fns };
});

vi.mock("electron", () => ({
  MessageChannelMain: class {
    port1 = { on: vi.fn(), off: vi.fn(), close: vi.fn() };
    port2 = { close: vi.fn() };
  },
  app: { getVersion: () => "1.0.0", getPath: () => "/tmp", isPackaged: false },
}));

let pluginsRoot: string;

// Nothing is "discovered" for these rows (empty on purpose), so start()
// exercises pruneStaleRegistryRows for every row getAll() returns, same as
// a row left behind by a plugin no longer passed this run.
vi.mock("../pluginDiscovery", () => ({
  discoverPlugins: () => [],
  userRoot: () => pluginsRoot,
}));

vi.mock("../pluginRegistryRepo", () => ({
  upsertPlugin: vi.fn(),
  markErrored: vi.fn(),
  markMissing: vi.fn(),
  getAll: vi.fn(() => []),
  getById: () => null,
  setUserDisabled: vi.fn(),
  deletePlugin: vi.fn(),
}));

function makeDeps(): MainPluginRuntimeDeps {
  return {
    ipcMain: {
      handle: vi.fn(),
      on: vi.fn(),
      off: vi.fn(),
      removeListener: vi.fn(),
      removeHandler: vi.fn(),
      removeAllListeners: vi.fn(),
    } as unknown as Electron.IpcMain,
    getWebContents: () => [],
    getCurrentRepository: () => null,
  } as MainPluginRuntimeDeps;
}

function makeRow(
  overrides: Partial<PluginRegistryRecord>
): PluginRegistryRecord {
  return {
    id: "@urc/stale",
    source: "user",
    path: "/does/not/matter",
    version: "1.0.0",
    enginesLore: "*",
    trust: null,
    enabled: true,
    userDisabled: false,
    installedAt: 0,
    updatedAt: 0,
    manifest: { id: "@urc/stale", version: "1.0.0" } as never,
    error: null,
    ...overrides,
  };
}

beforeEach(() => {
  pluginsRoot = realpathSync.native(
    mkdtempSync(path.join(os.tmpdir(), "prune-stale-root-"))
  );
  vi.mocked(getAll).mockReturnValue([]);
});

afterEach(() => {
  rmSync(pluginsRoot, { recursive: true, force: true });
  vi.clearAllMocks();
});

describe("MainPluginRuntime — pruneStaleRegistryRows", () => {
  it("keeps a user row whose folder genuinely exists inside the plugins root", async () => {
    const pluginDir = path.join(pluginsRoot, "@urc", "kept");
    mkdirSync(pluginDir, { recursive: true });
    vi.mocked(getAll).mockReturnValue([
      makeRow({ id: "@urc/kept", path: pluginDir }),
    ]);

    await new MainPluginRuntime(makeDeps()).start();

    expect(deletePlugin).not.toHaveBeenCalled();
  });

  it("prunes a user row whose folder is genuinely outside the plugins root", async () => {
    const outside = mkdtempSync(path.join(os.tmpdir(), "prune-stale-out-"));
    try {
      vi.mocked(getAll).mockReturnValue([
        makeRow({ id: "@urc/outside", path: outside }),
      ]);

      await new MainPluginRuntime(makeDeps()).start();

      expect(deletePlugin).toHaveBeenCalledWith("@urc/outside");
    } finally {
      rmSync(outside, { recursive: true, force: true });
    }
  });

  it("prunes a row whose folder is missing, same as before", async () => {
    vi.mocked(getAll).mockReturnValue([
      makeRow({
        id: "@urc/gone",
        path: path.join(pluginsRoot, "@urc", "gone"),
      }),
    ]);

    await new MainPluginRuntime(makeDeps()).start();

    expect(deletePlugin).toHaveBeenCalledWith("@urc/gone");
  });

  it("prunes a user row that is lexically inside the plugins root but symlinks outside", async () => {
    // The 4 cases above all pass under the old lexical-only check too; this
    // one only passes once the realpath/reconcile check is actually reached,
    // since a lexical-only check would read this row as kept.
    const outside = mkdtempSync(
      path.join(os.tmpdir(), "prune-stale-link-out-")
    );
    try {
      const linkPath = path.join(pluginsRoot, "@urc", "escaped");
      mkdirSync(path.dirname(linkPath), { recursive: true });
      symlinkSync(outside, linkPath);
      vi.mocked(getAll).mockReturnValue([
        makeRow({ id: "@urc/escaped", path: linkPath }),
      ]);

      await new MainPluginRuntime(makeDeps()).start();

      expect(deletePlugin).toHaveBeenCalledWith("@urc/escaped");
    } finally {
      rmSync(outside, { recursive: true, force: true });
    }
  });

  it("keeps a bundled row outside the plugins root — only user rows are checked for containment", async () => {
    const outside = mkdtempSync(path.join(os.tmpdir(), "prune-stale-bundled-"));
    try {
      vi.mocked(getAll).mockReturnValue([
        makeRow({ id: "@urc/bundled", source: "bundled", path: outside }),
      ]);

      await new MainPluginRuntime(makeDeps()).start();

      expect(deletePlugin).not.toHaveBeenCalled();
    } finally {
      rmSync(outside, { recursive: true, force: true });
    }
  });
});
