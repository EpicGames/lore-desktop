// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Integration test: plugin discovery, EAGER activation, and the
// PLUGIN_ACTIVATED broadcast.
//
// SCOPE — covered:
//   - discovery of dev-path plugins and manifest parsing
//   - eager activation via reg.activateEagerly() at initPluginManager()
//   - the PLUGIN_ACTIVATED broadcast payload (access grants verbatim)
//   - the NEGATIVE arm: a plugin without activateEagerly() is NOT activated
//     at boot
//
// NOT covered — demand-driven (onPage) activation. This file asserts only
// that Beta stays dormant; nothing here ever drives PLUGIN_ON_PAGE, so the
// wake path is untested by this file. Falsified, not assumed: stubbing the
// PLUGIN_ON_PAGE handler in rendererBridgeServer.ts to return immediately
// leaves this file GREEN while rendererBridgeServer.test.ts fails 3 tests.
//
// onPage activation IS covered by:
//   src/main/plugins/__tests__/rendererBridgeServer.test.ts
//   → describe("initRendererBridgeServer — PLUGIN_ON_PAGE (wakeability)")
//
// The renderer IPC surface is stubbed here (see makeStubIpcMain) — this file
// exercises the main-side flow only.
//
// FILENAME IS STALE: manifest-time page contributions were removed (pages are
// registered via provide() in renderer entries), so nothing in this file
// tests "manifest-time contributions". It should be renamed to
// `pluginActivationLifecycle.integration.test.ts`.

import { existsSync, mkdirSync, rmSync, writeFileSync } from "fs";
import os from "os";
import path from "path";

import { ipcEvent } from "@shared/ipcEvents";
import { resolveUserPluginsRoot } from "@shared/plugins/pluginsRoot";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type MockedFunction,
} from "vitest";

import type * as OsModuleNs from "os";

type OsModule = typeof OsModuleNs;

// Electron stubs must be set up before importing modules that touch the app.
const hostVersion = "1.3.0";
let tmpRoot: string;
let userDataDir: string;
let bundledRoot: string;
let userRoot: string;

vi.mock("electron", () => ({
  app: {
    getVersion: () => hostVersion,
    getAppPath: () => tmpRoot,
    isPackaged: false,
    getPath: (name: string) => {
      if (name === "userData") return userDataDir;
      return path.join(tmpRoot, name);
    },
  },
}));

vi.mock("os", async () => {
  const actual = await vi.importActual<OsModule>("os");
  return {
    ...actual,
    default: { ...actual, homedir: () => tmpRoot },
    homedir: () => tmpRoot,
  };
});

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

// In-memory pluginRegistryRepo so the integration test doesn't drag in
// better-sqlite3's native binary.
type RegistryRow = {
  id: string;
  source: string;
  path: string;
  version: string;
  enabled: boolean;
  userDisabled: boolean;
  error: string | null;
  manifest: Record<string, unknown>;
};

const memoryStore: Map<string, RegistryRow> = new Map();

vi.mock("../pluginRegistryRepo", () => ({
  upsertPlugin(input: {
    id: string;
    source: string;
    path: string;
    manifest: Record<string, unknown>;
    enabled?: boolean;
    error?: string | null;
  }) {
    const existing = memoryStore.get(input.id);
    memoryStore.set(input.id, {
      id: input.id,
      source: input.source,
      path: input.path,
      version: (input.manifest.version as string | undefined) ?? "",
      enabled: input.enabled !== false,
      // Mirrors the real ON CONFLICT clause, which leaves user_disabled
      // alone so the user's disable choice survives rediscovery at boot.
      userDisabled: existing?.userDisabled ?? false,
      error: input.error ?? null,
      manifest: input.manifest,
    });
  },
  markMissing(ids: string[]) {
    for (const [id, row] of memoryStore) {
      if (!ids.includes(id)) row.enabled = false;
    }
  },
  markErrored(id: string, error: string | null) {
    const row = memoryStore.get(id);
    if (row) row.error = error;
  },
  setEnabled(id: string, enabled: boolean) {
    const row = memoryStore.get(id);
    if (row) row.enabled = enabled;
  },
  setUserDisabled(id: string, userDisabled: boolean) {
    const row = memoryStore.get(id);
    if (row) row.userDisabled = userDisabled;
  },
  deletePlugin(id: string) {
    memoryStore.delete(id);
  },
  getAll(): RegistryRow[] {
    return Array.from(memoryStore.values());
  },
  getById(id: string): RegistryRow | null {
    return memoryStore.get(id) ?? null;
  },
}));

// Import after mocks are registered.
const { initPluginManager, shutdownPlugins, isPluginActive } =
  await import("../pluginManager");

function makeTmpRoot(prefix: string): string {
  return path.join(
    os.tmpdir(),
    `urc-manifest-time-${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}`
  );
}

// Plugin A: activates eagerly via activateEagerly(); writes a sentinel.
const alphaMainSource = `
  const fs = require('fs');
  const path = require('path');
  const { definePluginMain } = require('@lore-vcs/desktop-plugins-sdk');
  module.exports.default = definePluginMain(() => ({
    register(reg) {
      reg.activateEagerly();
      return undefined;
    },
    activate(context) {
      const sentinel = path.join(context.pluginDataPath, 'activated');
      fs.writeFileSync(sentinel, 'alpha');
    },
    deactivate() {}
  }));
`;

// Plugin B: demand-driven (no activateEagerly). Writes a sentinel for
// independent test-side timing verification.
const betaMainSource = `
  const fs = require('fs');
  const path = require('path');
  const { definePluginMain } = require('@lore-vcs/desktop-plugins-sdk');
  module.exports.default = definePluginMain(() => ({
    register(reg) {
      return undefined;
    },
    activate(context) {
      const sentinel = path.join(context.pluginDataPath, 'activated');
      fs.writeFileSync(sentinel, 'beta');
    },
    deactivate() {}
  }));
`;

interface PluginWriteOpts {
  id: string;
  access: string[];
  mainSource: string;
}

// Write a complete tmpdir plugin, including dist/main.js. Returns the
// absolute path to the plugin directory (suitable for devPaths).
function writeDevPlugin(rootDir: string, opts: PluginWriteOpts): string {
  const pluginDir = path.join(rootDir, ...opts.id.split("/"));
  mkdirSync(path.join(pluginDir, "dist"), { recursive: true });
  writeFileSync(
    path.join(pluginDir, "package.json"),
    JSON.stringify({
      name: opts.id,
      version: "0.1.0",
      engines: { lore: `^${hostVersion}` },
      plugin: {
        main: "dist/main.js",
        access: opts.access,
      },
    })
  );
  writeFileSync(path.join(pluginDir, "dist", "main.js"), opts.mainSource);
  return pluginDir;
}

// Fake ipcMain — initPluginManager wires the renderer bridge server at init,
// which calls .handle / .removeHandler. The integration test exercises the
// main-side flow only (renderer IPC paths have their own test), so no-op
// stubs are sufficient.
function makeStubIpcMain(): Electron.IpcMain {
  return {
    handle: vi.fn(),
    removeHandler: vi.fn(),
    on: vi.fn(),
    off: vi.fn(),
    removeAllListeners: vi.fn(),
  } as unknown as Electron.IpcMain;
}

type FakeWebContents = Electron.WebContents & {
  send: MockedFunction<(channel: string, payload: unknown) => void>;
  isDestroyed: MockedFunction<() => boolean>;
};

function makeFakeWebContents(): FakeWebContents {
  const wc = {
    send: vi.fn(),
    isDestroyed: vi.fn(() => false),
  };
  return wc as unknown as FakeWebContents;
}

beforeEach(() => {
  tmpRoot = makeTmpRoot("root");
  userDataDir = path.join(tmpRoot, "userData");
  bundledRoot = path.join(tmpRoot, "resources", "plugins");
  userRoot = resolveUserPluginsRoot(path.join(tmpRoot, "appData"));
  mkdirSync(tmpRoot, { recursive: true });
  mkdirSync(userDataDir, { recursive: true });
  mkdirSync(bundledRoot, { recursive: true });
  mkdirSync(userRoot, { recursive: true });

  memoryStore.clear();
});

afterEach(async () => {
  await shutdownPlugins().catch(() => {});
  rmSync(tmpRoot, { recursive: true, force: true });
});

// The sentinel is written to ctx.pluginDataPath, which lives at
// <userData>/plugin-data/<encoded plugin id> — never inside the plugin folder.
function sentinelExistsForPlugin(pluginId: string): boolean {
  const sentinel = path.join(
    userDataDir,
    "plugin-data",
    encodeURIComponent(pluginId),
    "activated"
  );
  return existsSync(sentinel);
}

function activatedPayloadsFor(wc: FakeWebContents): Array<{
  pluginId: string;
  access: readonly string[];
  trust: string;
}> {
  return wc.send.mock.calls
    .filter((c) => c[0] === ipcEvent.PLUGIN_ACTIVATED)
    .map(
      (c) =>
        c[1] as {
          pluginId: string;
          access: readonly string[];
          trust: string;
        }
    );
}

describe("plugin discovery + activation lifecycle", () => {
  it("discovers plugins and eagerly activates plugins calling activateEagerly()", async () => {
    // Plugin A: eager activation via activateEagerly().
    const alphaDir = writeDevPlugin(tmpRoot, {
      id: "@urc/alpha",
      access: [],
      mainSource: alphaMainSource,
    });

    // Plugin B: demand-driven (no activateEagerly).
    const betaDir = writeDevPlugin(tmpRoot, {
      id: "@urc/beta",
      access: [],
      mainSource: betaMainSource,
    });

    const wc = makeFakeWebContents();

    await initPluginManager({
      ipcMain: makeStubIpcMain(),
      getWebContents: () => [wc],
      getCurrentRepository: () => null,
      devPaths: [alphaDir, betaDir],
    });

    // Alpha must have activated (sentinel written, router sees the plugin
    // as active). Beta must NOT have activated.
    expect(sentinelExistsForPlugin("@urc/alpha")).toBe(true);
    expect(isPluginActive("@urc/alpha")).toBe(true);

    expect(sentinelExistsForPlugin("@urc/beta")).toBe(false);
    expect(isPluginActive("@urc/beta")).toBe(false);

    // Nothing was written inside the plugin's own folder: for a dev plugin
    // that is the developer's working tree, for a packaged one the signed
    // app bundle.
    expect(existsSync(path.join(alphaDir, "data"))).toBe(false);

    // PLUGIN_ACTIVATED lifecycle broadcast for Alpha carries the manifest's
    // access grants verbatim.
    const activatedCalls = activatedPayloadsFor(wc);
    const alphaActivated = activatedCalls.find(
      (p) => p.pluginId === "@urc/alpha"
    );
    expect(alphaActivated).toBeDefined();
    expect(alphaActivated!.access).toEqual([]);

    // No PLUGIN_ACTIVATED for Beta yet.
    expect(
      activatedCalls.find((p) => p.pluginId === "@urc/beta")
    ).toBeUndefined();
  });
});
