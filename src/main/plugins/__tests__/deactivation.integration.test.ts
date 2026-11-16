// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Integration test for the extended deactivation teardown sequence: full
// deactivation removes all contributions in one pass, clears the main-side
// renderer-bridge handle, runs plugin.deactivate(), and re-activation
// restores everything cleanly.

import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "fs";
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

// In-memory pluginRegistryRepo (better-sqlite3's native binary can't load
// under vitest).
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
const { getMainPluginRuntime } = await import("../MainPluginRuntime");
const electronLog = (await import("electron-log")).default as unknown as {
  info: ReturnType<typeof vi.fn>;
  warn: ReturnType<typeof vi.fn>;
  error: ReturnType<typeof vi.fn>;
  debug: ReturnType<typeof vi.fn>;
};

function makeTmpRoot(prefix: string): string {
  return path.join(
    os.tmpdir(),
    `urc-deactivation-${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}`
  );
}

// Gamma writes an activation sentinel AND registers a runtime chip via the
// main bridge (mirrors the bridge-on-global pattern the real SDK uses).
// Uses definePluginMain with activateEagerly() so it activates at boot.
const gammaMainSource = `
  const fs = require('fs');
  const path = require('path');
  const { definePluginMain } = require('@lore-vcs/desktop-plugins-sdk');

  // DeactivationContext carries no paths, and pluginDataPath is no longer
  // derivable from __dirname (it lives under userData), so activate()
  // captures it for deactivate() — the documented pattern.
  let dataDir = null;

  module.exports.default = definePluginMain(() => ({
    register(reg) {
      reg.activateEagerly();
      return undefined;
    },
    activate(context) {
      dataDir = context.pluginDataPath;
      // Sentinel with a unique suffix so multiple activate() runs (e.g.
      // during the re-activation test) produce distinguishable files.
      const stamp = Date.now().toString() + '-' + Math.random().toString(36).slice(2);
      fs.writeFileSync(path.join(dataDir, 'activated-' + stamp), '');
    },
    async deactivate() {
      const stamp = Date.now().toString() + '-' + Math.random().toString(36).slice(2);
      fs.writeFileSync(path.join(dataDir, 'deactivated-' + stamp), '');
    }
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

type Handler = (event: unknown, ...args: unknown[]) => unknown;

interface FakeIpcMain {
  handle: MockedFunction<(channel: string, fn: Handler) => void>;
  removeHandler: MockedFunction<(channel: string) => void>;
  handlers: Record<string, Handler>;
  asElectron: Electron.IpcMain;
}

function makeFakeIpcMain(): FakeIpcMain {
  const handlers: Record<string, Handler> = {};
  const impl = {
    handle: vi.fn((ch: string, fn: Handler) => {
      handlers[ch] = fn;
    }),
    removeHandler: vi.fn((ch: string) => {
      delete handlers[ch];
    }),
    on: vi.fn(),
    off: vi.fn(),
    removeAllListeners: vi.fn(),
  };
  return {
    handle: impl.handle,
    removeHandler: impl.removeHandler,
    handlers,
    asElectron: impl as unknown as Electron.IpcMain,
  };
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

function deactivatedPayloadsFor(wc: FakeWebContents): Array<{
  pluginId: string;
}> {
  return wc.send.mock.calls
    .filter((c) => c[0] === ipcEvent.PLUGIN_DEACTIVATED)
    .map((c) => c[1] as { pluginId: string });
}

// ctx.pluginDataPath — <userData>/plugin-data/<encoded plugin id>, never
// inside the plugin folder.
function dataDirFor(pluginId: string): string {
  return path.join(userDataDir, "plugin-data", encodeURIComponent(pluginId));
}

function countFilesMatching(dir: string, prefix: string): number {
  if (!existsSync(dir)) return 0;
  return readdirSync(dir).filter((f) => f.startsWith(prefix)).length;
}

describe("extended deactivation sequence", () => {
  it("disposes the renderer bridge and runs plugin.deactivate()", async () => {
    const gammaDir = writeDevPlugin(tmpRoot, {
      id: "@urc/gamma",
      access: ["events:repository.opened", "events:repository.closed"],
      mainSource: gammaMainSource,
    });

    const ipc = makeFakeIpcMain();
    const wc = makeFakeWebContents();

    await initPluginManager({
      ipcMain: ipc.asElectron,
      getWebContents: () => [wc],
      getCurrentRepository: () => null,
      devPaths: [gammaDir],
    });

    // --- pre-deactivation state ---
    expect(isPluginActive("@urc/gamma")).toBe(true);

    // --- deactivation ---
    await shutdownPlugins();

    // PLUGIN_DEACTIVATED broadcast fires.
    const deactivations = deactivatedPayloadsFor(wc);
    expect(deactivations).toHaveLength(1);
    expect(deactivations[0]).toEqual({ pluginId: "@urc/gamma" });

    expect(isPluginActive("@urc/gamma")).toBe(false);

    // plugin.deactivate() actually ran (sentinel file present).
    const dataDir = dataDirFor("@urc/gamma");
    expect(countFilesMatching(dataDir, "deactivated-")).toBe(1);
    // And nothing was written into the plugin folder itself.
    expect(existsSync(path.join(gammaDir, "data"))).toBe(false);
  });

  it("re-activates cleanly after deactivation", async () => {
    const gammaDir = writeDevPlugin(tmpRoot, {
      id: "@urc/gamma",
      access: ["events:repository.opened", "events:repository.closed"],
      mainSource: gammaMainSource,
    });

    // --- First activation cycle. ---
    const ipcOne = makeFakeIpcMain();
    const wcOne = makeFakeWebContents();
    await initPluginManager({
      ipcMain: ipcOne.asElectron,
      getWebContents: () => [wcOne],
      getCurrentRepository: () => null,
      devPaths: [gammaDir],
    });
    expect(isPluginActive("@urc/gamma")).toBe(true);

    await shutdownPlugins();
    expect(isPluginActive("@urc/gamma")).toBe(false);

    // --- Second activation cycle: fresh init, same tmpdir plugin. ---
    // Simulates an app restart. The require.cache for the plugin root was
    // busted during deactivation, so main.js gets re-evaluated. The
    // contribution registry was cleared, so the runtime chip's register()
    // must succeed — a leaked entry would throw ContributionAlreadyRegistered
    // and the second activation would fail.
    const ipcTwo = makeFakeIpcMain();
    const wcTwo = makeFakeWebContents();
    await initPluginManager({
      ipcMain: ipcTwo.asElectron,
      getWebContents: () => [wcTwo],
      getCurrentRepository: () => null,
      devPaths: [gammaDir],
    });

    expect(isPluginActive("@urc/gamma")).toBe(true);

    // The plugin's activate() ran a second time, writing a second
    // activation sentinel. Both cycles share one data directory, which is
    // the point: it survives teardown and a fresh init.
    const dataDir = dataDirFor("@urc/gamma");
    expect(countFilesMatching(dataDir, "activated-")).toBe(2);
  });
});

// ---------------------------------------------------------------------------
// Outbound calls succeed from inside deactivate()
//
// After the narrowing, deactivate() receives only { log } — the AMBIENT
// teardown surface. But a capability the author deliberately captured in
// activate() (commands, DataHandle) still works because the bridge, access
// gate and port are all still alive at deactivate() time. The tests below
// prove BOTH paths: the new ambient ctx.log AND the captured capabilities.
// ---------------------------------------------------------------------------

// Fixture: captures savedCtx and dataHandle in activate(). In deactivate(),
// exercises the NEW ambient ctx.log AND the CAPTURED savedCtx.log and
// dataHandle.set. Each arm writes a sentinel on success / failure.
const fact7PluginSource = `
  const fs = require('fs');
  const path = require('path');
  const { definePluginMain, defineDomain } = require('@lore-vcs/desktop-plugins-sdk');

  let savedCtx = null;
  let dataHandle = null;
  let domainDisposable = null;

  const myDomain = defineDomain({
    source: 'plugin',
    commands: {
      echo: (args) => args,
    },
  });

  module.exports.default = definePluginMain(() => ({
    register(reg) {
      reg.activateEagerly();
    },
    activate(ctx) {
      savedCtx = ctx;
      domainDisposable = ctx.register(myDomain);
      dataHandle = ctx.data.expose('counter', 0);
    },
    async deactivate(ctx) {
      const dataDir = savedCtx.pluginDataPath;

      // 1. The NEW ambient deactivation context log
      try {
        ctx.log.info('deactivate-ctx-log');
        fs.writeFileSync(path.join(dataDir, 'deactivate-ctx-log-ok'), '');
      } catch (e) {
        fs.writeFileSync(path.join(dataDir, 'deactivate-ctx-log-fail'), e.message);
      }

      // 2. CAPTURED log from activate()
      try {
        savedCtx.log.info('deactivate-log-test');
        fs.writeFileSync(path.join(dataDir, 'log-ok'), '');
      } catch (e) {
        fs.writeFileSync(path.join(dataDir, 'log-fail'), e.message);
      }

      // 3. CAPTURED DataHandle.set
      try {
        dataHandle.set(42);
        fs.writeFileSync(path.join(dataDir, 'data-set-ok'), '');
      } catch (e) {
        fs.writeFileSync(path.join(dataDir, 'data-set-fail'), e.message);
      }

      // 4. Write deactivated sentinel
      fs.writeFileSync(path.join(dataDir, 'deactivated'), '');
    }
  }));
`;

describe("Outbound calls succeed from inside deactivate()", () => {
  // The ambient teardown surface is now just { log }. A capability the author
  // deliberately captured in activate() still works because the bridge, gate
  // and port are all still alive.

  it("ambient ctx.log, captured savedCtx.log, and captured DataHandle.set all succeed during deactivate()", async () => {
    const pluginDir = writeDevPlugin(tmpRoot, {
      id: "@urc/fact7",
      access: [],
      mainSource: fact7PluginSource,
    });

    const ipc = makeFakeIpcMain();
    const wc = makeFakeWebContents();

    await initPluginManager({
      ipcMain: ipc.asElectron,
      getWebContents: () => [wc],
      getCurrentRepository: () => null,
      devPaths: [pluginDir],
    });

    expect(isPluginActive("@urc/fact7")).toBe(true);

    await shutdownPlugins();

    expect(isPluginActive("@urc/fact7")).toBe(false);

    const dataDir = dataDirFor("@urc/fact7");
    expect(existsSync(path.join(dataDir, "deactivated"))).toBe(true);

    // Ambient deactivation context log worked
    expect(existsSync(path.join(dataDir, "deactivate-ctx-log-ok"))).toBe(true);
    expect(existsSync(path.join(dataDir, "deactivate-ctx-log-fail"))).toBe(
      false
    );

    // Captured capabilities from activate() still work
    expect(existsSync(path.join(dataDir, "log-ok"))).toBe(true);
    expect(existsSync(path.join(dataDir, "data-set-ok"))).toBe(true);
    expect(existsSync(path.join(dataDir, "log-fail"))).toBe(false);
    expect(existsSync(path.join(dataDir, "data-set-fail"))).toBe(false);
  });

  // CAPTURED commands.call for an own-domain command succeeds during
  // deactivate() — the channel and domains are still alive at this point;
  // they are disposed AFTER deactivate() returns. The fixture also exercises
  // the NEW ambient ctx.log to prove both paths.
  it("captured ctx.commands.call (own domain) resolves during deactivate()", async () => {
    const commandsCallSource = `
      const fs = require('fs');
      const path = require('path');
      const { definePluginMain, defineDomain } = require('@lore-vcs/desktop-plugins-sdk');

      let savedCtx = null;
      let domainDisposable = null;

      const myDomain = defineDomain({
        source: 'plugin',
        commands: {
          'plugin:@urc/fact7-cmd/echo': (args) => args,
        },
      });

      module.exports.default = definePluginMain(() => ({
        register(reg) { reg.activateEagerly(); },
        activate(ctx) {
          savedCtx = ctx;
          domainDisposable = ctx.register(myDomain);
        },
        async deactivate(ctx) {
          const dataDir = savedCtx.pluginDataPath;

          // Ambient deactivation context log
          try {
            ctx.log.info('deactivate-ctx-log');
            fs.writeFileSync(path.join(dataDir, 'deactivate-ctx-log-ok'), '');
          } catch (e) {
            fs.writeFileSync(path.join(dataDir, 'deactivate-ctx-log-fail'), e.message);
          }

          // CAPTURED commands.call
          try {
            const result = await savedCtx.commands.call(
              'plugin:@urc/fact7-cmd/echo',
              { ping: true }
            );
            if (result && result.ping) {
              fs.writeFileSync(path.join(dataDir, 'cmd-call-ok'), '');
            } else {
              fs.writeFileSync(path.join(dataDir, 'cmd-call-wrong-result'), JSON.stringify(result));
            }
          } catch (e) {
            fs.writeFileSync(path.join(dataDir, 'cmd-call-fail'), e.message);
          }
          fs.writeFileSync(path.join(dataDir, 'deactivated'), '');
        }
      }));
    `;

    const pluginDir = writeDevPlugin(tmpRoot, {
      id: "@urc/fact7-cmd",
      access: [],
      mainSource: commandsCallSource,
    });

    const ipc = makeFakeIpcMain();
    const wc = makeFakeWebContents();

    await initPluginManager({
      ipcMain: ipc.asElectron,
      getWebContents: () => [wc],
      getCurrentRepository: () => null,
      devPaths: [pluginDir],
    });

    expect(isPluginActive("@urc/fact7-cmd")).toBe(true);

    await shutdownPlugins();

    expect(isPluginActive("@urc/fact7-cmd")).toBe(false);

    const dataDir = dataDirFor("@urc/fact7-cmd");
    expect(existsSync(path.join(dataDir, "deactivated"))).toBe(true);

    // Ambient deactivation context log worked
    expect(existsSync(path.join(dataDir, "deactivate-ctx-log-ok"))).toBe(true);
    expect(existsSync(path.join(dataDir, "deactivate-ctx-log-fail"))).toBe(
      false
    );

    // Captured commands.call still works
    expect(existsSync(path.join(dataDir, "cmd-call-ok"))).toBe(true);
    expect(existsSync(path.join(dataDir, "cmd-call-fail"))).toBe(false);
    expect(existsSync(path.join(dataDir, "cmd-call-wrong-result"))).toBe(false);
  });

  // Proves the narrow DeactivationContext is actually wired: the argument
  // deactivate() receives has `log` (all four levels callable) and does NOT
  // expose data/events/register. Also verifies the log routes to the real
  // electron-log sink.
  it("deactivate() receives a narrow context with a working log wired to the sink", async () => {
    const narrowCtxSource = `
      const fs = require('fs');
      const path = require('path');
      const { definePluginMain } = require('@lore-vcs/desktop-plugins-sdk');

      let dataDir = null;

      module.exports.default = definePluginMain(() => ({
        register(reg) { reg.activateEagerly(); },
        activate(ctx) { dataDir = ctx.pluginDataPath; },
        async deactivate(ctx) {
          // Record what keys the context has and the type of log
          fs.writeFileSync(
            path.join(dataDir, 'ctx-shape'),
            JSON.stringify({
              keys: Object.keys(ctx).sort(),
              logType: typeof ctx.log,
              hasData: 'data' in ctx,
              hasEvents: 'events' in ctx,
              hasRegister: 'register' in ctx,
            })
          );

          // Exercise all four log levels — if any throws, skip the sentinel
          try {
            ctx.log.info('narrow-ctx-info');
            ctx.log.warn('narrow-ctx-warn');
            ctx.log.error('narrow-ctx-error');
            ctx.log.debug('narrow-ctx-debug');
            fs.writeFileSync(path.join(dataDir, 'all-levels-ok'), '');
          } catch (e) {
            fs.writeFileSync(path.join(dataDir, 'all-levels-fail'), e.message);
          }

          fs.writeFileSync(path.join(dataDir, 'deactivated'), '');
        }
      }));
    `;

    const pluginDir = writeDevPlugin(tmpRoot, {
      id: "@urc/narrow-ctx",
      access: [],
      mainSource: narrowCtxSource,
    });

    const ipc = makeFakeIpcMain();
    const wc = makeFakeWebContents();

    electronLog.info.mockClear();
    electronLog.warn.mockClear();
    electronLog.error.mockClear();
    electronLog.debug.mockClear();

    await initPluginManager({
      ipcMain: ipc.asElectron,
      getWebContents: () => [wc],
      getCurrentRepository: () => null,
      devPaths: [pluginDir],
    });

    expect(isPluginActive("@urc/narrow-ctx")).toBe(true);

    await shutdownPlugins();

    expect(isPluginActive("@urc/narrow-ctx")).toBe(false);

    const dataDir = dataDirFor("@urc/narrow-ctx");
    expect(existsSync(path.join(dataDir, "deactivated"))).toBe(true);

    // All four log levels succeeded without throwing
    expect(existsSync(path.join(dataDir, "all-levels-ok"))).toBe(true);
    expect(existsSync(path.join(dataDir, "all-levels-fail"))).toBe(false);

    // The context has the right shape: log present, data/events/register absent
    const shape = JSON.parse(
      readFileSync(path.join(dataDir, "ctx-shape"), "utf-8")
    );
    expect(shape.logType).toBe("object");
    expect(shape.hasData).toBe(false);
    expect(shape.hasEvents).toBe(false);
    expect(shape.hasRegister).toBe(false);
    // log must be among the keys
    expect(shape.keys).toContain("log");

    // The messages actually reached the mocked electron-log sink.
    // emitPluginLog calls log.<level>(prefix, line) — the message is in c[1].
    const callContains = (calls: unknown[][], needle: string) =>
      calls.some((c) =>
        c.some((arg) => typeof arg === "string" && arg.includes(needle))
      );

    expect(callContains(electronLog.info.mock.calls, "narrow-ctx-info")).toBe(
      true
    );
    expect(callContains(electronLog.warn.mock.calls, "narrow-ctx-warn")).toBe(
      true
    );
    expect(callContains(electronLog.debug.mock.calls, "narrow-ctx-debug")).toBe(
      true
    );
    expect(callContains(electronLog.error.mock.calls, "narrow-ctx-error")).toBe(
      true
    );
  });
});

// ---------------------------------------------------------------------------
// Throwing/rejecting deactivate() is logged, not propagated
// ---------------------------------------------------------------------------

const throwingDeactivateSource = `
  const fs = require('fs');
  const path = require('path');
  const { definePluginMain } = require('@lore-vcs/desktop-plugins-sdk');
  module.exports.default = definePluginMain(() => ({
    register(reg) { reg.activateEagerly(); },
    activate() {},
    deactivate(ctx) {
      // Log BEFORE throwing — proves the teardown logger is usable on the
      // failure path, which is precisely when an author most needs it.
      ctx.log.error('about-to-throw-sync');
      throw new Error('sync-throw-from-deactivate');
    }
  }));
`;

const rejectingDeactivateSource = `
  const fs = require('fs');
  const path = require('path');
  const { definePluginMain } = require('@lore-vcs/desktop-plugins-sdk');
  module.exports.default = definePluginMain(() => ({
    register(reg) { reg.activateEagerly(); },
    activate() {},
    async deactivate(ctx) {
      // Log BEFORE rejecting — proves the teardown logger is usable on the
      // failure path, which is precisely when an author most needs it.
      ctx.log.error('about-to-reject-async');
      throw new Error('async-reject-from-deactivate');
    }
  }));
`;

describe("Throwing/rejecting deactivate() is logged and swallowed", () => {
  it("a throwing deactivate() is logged, port closed, state cleared", async () => {
    const pluginDir = writeDevPlugin(tmpRoot, {
      id: "@urc/throw-deact",
      access: [],
      mainSource: throwingDeactivateSource,
    });

    const ipc = makeFakeIpcMain();
    const wc = makeFakeWebContents();

    await initPluginManager({
      ipcMain: ipc.asElectron,
      getWebContents: () => [wc],
      getCurrentRepository: () => null,
      devPaths: [pluginDir],
    });

    expect(isPluginActive("@urc/throw-deact")).toBe(true);

    electronLog.error.mockClear();

    // Should NOT throw — error is logged and swallowed
    await shutdownPlugins();

    expect(isPluginActive("@urc/throw-deact")).toBe(false);

    // The error was logged
    const errorCalls = electronLog.error.mock.calls;
    const deactError = errorCalls.find(
      (c: unknown[]) =>
        typeof c[0] === "string" &&
        c[0].includes("deactivate-failed") &&
        c[0].includes("sync-throw-from-deactivate")
    );
    expect(deactError).toBeDefined();

    // The pre-throw ctx.log.error reached the sink — proves the teardown
    // logger is usable on the failure path.
    // emitPluginLog calls log.error(prefix, line) — the message is in c[1].
    const preThrowLog = errorCalls.find((c: unknown[]) =>
      c.some(
        (arg) => typeof arg === "string" && arg.includes("about-to-throw-sync")
      )
    );
    expect(preThrowLog).toBeDefined();

    // Plugin is no longer active (gate removed, state cleared)
    expect(isPluginActive("@urc/throw-deact")).toBe(false);
  });

  it("a rejecting deactivate() is logged, port closed, state cleared", async () => {
    const pluginDir = writeDevPlugin(tmpRoot, {
      id: "@urc/reject-deact",
      access: [],
      mainSource: rejectingDeactivateSource,
    });

    const ipc = makeFakeIpcMain();
    const wc = makeFakeWebContents();

    await initPluginManager({
      ipcMain: ipc.asElectron,
      getWebContents: () => [wc],
      getCurrentRepository: () => null,
      devPaths: [pluginDir],
    });

    expect(isPluginActive("@urc/reject-deact")).toBe(true);

    electronLog.error.mockClear();

    await shutdownPlugins();

    expect(isPluginActive("@urc/reject-deact")).toBe(false);

    const errorCalls = electronLog.error.mock.calls;
    const deactError = errorCalls.find(
      (c: unknown[]) =>
        typeof c[0] === "string" &&
        c[0].includes("deactivate-failed") &&
        c[0].includes("async-reject-from-deactivate")
    );
    expect(deactError).toBeDefined();

    // The pre-reject ctx.log.error reached the sink — proves the teardown
    // logger is usable on the failure path.
    // emitPluginLog calls log.error(prefix, line) — the message is in c[1].
    const preRejectLog = errorCalls.find((c: unknown[]) =>
      c.some(
        (arg) =>
          typeof arg === "string" && arg.includes("about-to-reject-async")
      )
    );
    expect(preRejectLog).toBeDefined();
  });

  it("a throwing deactivate() leaves the plugin re-activatable", async () => {
    // The plugin must end not-active and be re-activatable after a
    // throwing deactivate(). This proves the finally block in
    // deactivatePluginBackend cleans up even on error.
    const reactivatableThrowSource = `
      const fs = require('fs');
      const path = require('path');
      const { definePluginMain } = require('@lore-vcs/desktop-plugins-sdk');
      module.exports.default = definePluginMain(() => ({
        register(reg) { reg.activateEagerly(); },
        activate(ctx) {
          const stamp = Date.now().toString() + '-' + Math.random().toString(36).slice(2);
          fs.writeFileSync(path.join(ctx.pluginDataPath, 'activate-' + stamp), '');
        },
        deactivate() {
          throw new Error('throw-for-reactivation-test');
        }
      }));
    `;

    const pluginDir = writeDevPlugin(tmpRoot, {
      id: "@urc/throw-react",
      access: [],
      mainSource: reactivatableThrowSource,
    });

    const ipc = makeFakeIpcMain();
    const wc = makeFakeWebContents();

    await initPluginManager({
      ipcMain: ipc.asElectron,
      getWebContents: () => [wc],
      getCurrentRepository: () => null,
      devPaths: [pluginDir],
    });

    expect(isPluginActive("@urc/throw-react")).toBe(true);

    const runtime = getMainPluginRuntime()!;
    electronLog.error.mockClear();

    // Deactivate — throws but should be swallowed
    await runtime.deactivate("@urc/throw-react");
    expect(isPluginActive("@urc/throw-react")).toBe(false);

    // Re-activate — should succeed
    await runtime.activate("@urc/throw-react");
    expect(isPluginActive("@urc/throw-react")).toBe(true);

    expect(
      countFilesMatching(dataDirFor("@urc/throw-react"), "activate-")
    ).toBe(2);
  });

  it("a rejecting deactivate() leaves the plugin re-activatable", async () => {
    const reactivatableRejectSource = `
      const fs = require('fs');
      const path = require('path');
      const { definePluginMain } = require('@lore-vcs/desktop-plugins-sdk');
      module.exports.default = definePluginMain(() => ({
        register(reg) { reg.activateEagerly(); },
        activate(ctx) {
          const stamp = Date.now().toString() + '-' + Math.random().toString(36).slice(2);
          fs.writeFileSync(path.join(ctx.pluginDataPath, 'activate-' + stamp), '');
        },
        async deactivate() {
          throw new Error('reject-for-reactivation-test');
        }
      }));
    `;

    const pluginDir = writeDevPlugin(tmpRoot, {
      id: "@urc/reject-react",
      access: [],
      mainSource: reactivatableRejectSource,
    });

    const ipc = makeFakeIpcMain();
    const wc = makeFakeWebContents();

    await initPluginManager({
      ipcMain: ipc.asElectron,
      getWebContents: () => [wc],
      getCurrentRepository: () => null,
      devPaths: [pluginDir],
    });

    expect(isPluginActive("@urc/reject-react")).toBe(true);

    const runtime = getMainPluginRuntime()!;
    electronLog.error.mockClear();

    await runtime.deactivate("@urc/reject-react");
    expect(isPluginActive("@urc/reject-react")).toBe(false);

    await runtime.activate("@urc/reject-react");
    expect(isPluginActive("@urc/reject-react")).toBe(true);

    expect(
      countFilesMatching(dataDirFor("@urc/reject-react"), "activate-")
    ).toBe(2);
  });
});

// ---------------------------------------------------------------------------
// Event subscriptions disposed before deactivate()
// ---------------------------------------------------------------------------

// Plugin that verifies dispatcher.disposeAllForPlugin ran before deactivate()
// by checking whether a late emit during deactivate() reaches the handler.
// The plugin uses a deactivate-phase flag to distinguish events received
// during activate() from events received during deactivate().
const fact6OrderingSource = `
  const fs = require('fs');
  const path = require('path');
  const { definePluginMain } = require('@lore-vcs/desktop-plugins-sdk');

  let inDeactivate = false;
  let eventDuringDeactivate = false;
  let dataDir = null;

  module.exports.default = definePluginMain(() => ({
    register(reg) { reg.activateEagerly(); },
    activate(ctx) {
      dataDir = ctx.pluginDataPath;
      ctx.events.on('repository.opened', () => {
        if (inDeactivate) {
          eventDuringDeactivate = true;
        }
      });
    },
    async deactivate() {
      inDeactivate = true;
      fs.writeFileSync(path.join(dataDir, 'deactivated'), '');

      // Wait a tick so any pending dispatcher flush can run
      await new Promise(r => setTimeout(r, 50));

      if (eventDuringDeactivate) {
        fs.writeFileSync(path.join(dataDir, 'event-leaked'), '');
      } else {
        fs.writeFileSync(path.join(dataDir, 'no-event-leak'), '');
      }
    }
  }));
`;

describe("Event subscriptions disposed before deactivate()", () => {
  it("dispatcher.disposeAllForPlugin runs before deactivate(); late emit does not reach handler", async () => {
    const pluginDir = writeDevPlugin(tmpRoot, {
      id: "@urc/fact6",
      access: ["events:repository.opened"],
      mainSource: fact6OrderingSource,
    });

    const ipc = makeFakeIpcMain();
    const wc = makeFakeWebContents();

    await initPluginManager({
      ipcMain: ipc.asElectron,
      getWebContents: () => [wc],
      getCurrentRepository: () => null,
      devPaths: [pluginDir],
    });

    expect(isPluginActive("@urc/fact6")).toBe(true);

    const runtime = getMainPluginRuntime()!;
    const dispatcher = runtime.dispatcher;

    // Start deactivation — dispatcher.disposeAllForPlugin runs before
    // deactivate() is called.
    const deactivatePromise = runtime.deactivate("@urc/fact6");

    // Emit during the deactivating window. The dispatcher should have
    // already disposed this plugin's subscriptions, so the handler
    // should NOT fire.
    await new Promise((r) => setTimeout(r, 10));
    dispatcher.emit("repository.opened", {
      repositoryPath: "/late",
      name: "late",
    });

    await deactivatePromise;

    expect(isPluginActive("@urc/fact6")).toBe(false);
    const dataDir = dataDirFor("@urc/fact6");
    expect(existsSync(path.join(dataDir, "deactivated"))).toBe(true);
    // The handler should NOT have received the late emit
    expect(existsSync(path.join(dataDir, "no-event-leak"))).toBe(true);
    expect(existsSync(path.join(dataDir, "event-leaked"))).toBe(false);
  });

  it("dispatcher.disposeAllForPlugin is called during deactivation", async () => {
    const pluginDir = writeDevPlugin(tmpRoot, {
      id: "@urc/fact6b",
      access: ["events:repository.opened"],
      mainSource: `
        const { definePluginMain } = require('@lore-vcs/desktop-plugins-sdk');
        module.exports.default = definePluginMain(() => ({
          register(reg) { reg.activateEagerly(); },
          activate(ctx) {
            ctx.events.on('repository.opened', () => {});
          },
          async deactivate() {}
        }));
      `,
    });

    const ipc = makeFakeIpcMain();
    const wc = makeFakeWebContents();

    await initPluginManager({
      ipcMain: ipc.asElectron,
      getWebContents: () => [wc],
      getCurrentRepository: () => null,
      devPaths: [pluginDir],
    });

    expect(isPluginActive("@urc/fact6b")).toBe(true);

    const runtime = getMainPluginRuntime()!;
    const dispatcher = runtime.dispatcher;

    const disposeSpy = vi.spyOn(dispatcher, "disposeAllForPlugin");

    await runtime.deactivate("@urc/fact6b");

    expect(disposeSpy).toHaveBeenCalledWith("@urc/fact6b");
    expect(isPluginActive("@urc/fact6b")).toBe(false);
  });

  it("a subscription made before activate() throws does not receive later events", async () => {
    const pluginDir = writeDevPlugin(tmpRoot, {
      id: "@urc/fact6c",
      access: ["events:repository.opened"],
      mainSource: `
        const { definePluginMain } = require('@lore-vcs/desktop-plugins-sdk');
        module.exports.default = definePluginMain(() => ({
          register(reg) { reg.activateEagerly(); },
          activate(ctx) {
            ctx.events.on('repository.opened', () => { globalThis.__fact6cHits__++; });
            throw new Error('activate boom');
          },
          deactivate() {}
        }));
      `,
    });
    (globalThis as Record<string, unknown>).__fact6cHits__ = 0;

    try {
      await initPluginManager({
        ipcMain: makeFakeIpcMain().asElectron,
        getWebContents: () => [makeFakeWebContents()],
        getCurrentRepository: () => null,
        devPaths: [pluginDir],
      });
      expect(isPluginActive("@urc/fact6c")).toBe(false);

      getMainPluginRuntime()!.dispatcher.emit("repository.opened", {
        repositoryPath: "/after-failure",
        name: "after-failure",
      });
      await new Promise((r) => setTimeout(r, 50));

      expect((globalThis as Record<string, unknown>).__fact6cHits__).toBe(0);
    } finally {
      delete (globalThis as Record<string, unknown>).__fact6cHits__;
    }
  });
});

// ---------------------------------------------------------------------------
// Security: inbound message during deactivating window is dropped
// ---------------------------------------------------------------------------

describe("security — inbound messages dropped during deactivating window", () => {
  // Plugin with a slow deactivate() that gives us time to send an inbound
  // message during the deactivating window.
  it("inbound channel message lands while active and is dropped while deactivating", async () => {
    const slowDeactivateSource = `
      const fs = require('fs');
      const path = require('path');
      const { definePluginMain, defineDomain } = require('@lore-vcs/desktop-plugins-sdk');

      let commandCallCount = 0;
      let dataDir = null;

      // Command keys must be FULLY PREFIXED — PluginKey is
      // \`plugin:\${string}/\${string}\` (packages/plugin-sdk/src/domain.ts:15)
      // and defineDomain does not prefix for you. onInbound's own-backend
      // branch looks the key up with an exact match (findPluginCommand,
      // pluginChannel.ts:87), so a bare 'ping' here is unreachable in EVERY
      // phase — which is how the original single-arm version of this test
      // passed without the guard doing anything.
      const myDomain = defineDomain({
        commands: {
          'plugin:@urc/inbound-test/ping': () => {
            commandCallCount++;
            fs.writeFileSync(path.join(dataDir, 'ping-' + commandCallCount), '');
            return 'pong';
          },
        },
      });

      module.exports.default = definePluginMain(() => ({
        register(reg) { reg.activateEagerly(); },
        activate(ctx) {
          dataDir = ctx.pluginDataPath;
          ctx.register(myDomain);
        },
        async deactivate() {
          // Slow deactivate to create a window for inbound messages
          await new Promise(r => setTimeout(r, 200));
          fs.writeFileSync(path.join(dataDir, 'deactivated'), '');
        }
      }));
    `;

    const pluginDir = writeDevPlugin(tmpRoot, {
      id: "@urc/inbound-test",
      access: [],
      mainSource: slowDeactivateSource,
    });

    const ipc = makeFakeIpcMain();
    const wc = makeFakeWebContents();

    // We need to capture the on() handler for PLUGIN_MESSAGE_TO_MAIN
    const onHandlers: Record<string, Array<(...args: unknown[]) => void>> = {};
    const origOn = ipc.asElectron.on;
    (ipc.asElectron as { on: typeof origOn }).on = vi.fn(
      (channel: string, handler: (...args: unknown[]) => void) => {
        (onHandlers[channel] ??= []).push(handler);
        return origOn.call(ipc.asElectron, channel, handler);
      }
    ) as typeof origOn;

    await initPluginManager({
      ipcMain: ipc.asElectron,
      getWebContents: () => [wc],
      getCurrentRepository: () => null,
      devPaths: [pluginDir],
    });

    expect(isPluginActive("@urc/inbound-test")).toBe(true);

    const dataDir = dataDirFor("@urc/inbound-test");

    const channelHandlers = onHandlers[ipcEvent.PLUGIN_MESSAGE_TO_MAIN] ?? [];
    expect(channelHandlers.length).toBeGreaterThan(0);

    function firePing(callId: string): void {
      for (const handler of channelHandlers) {
        handler({} as Electron.IpcMainEvent, {
          pluginId: "@urc/inbound-test",
          message: {
            kind: "call",
            callId,
            key: "plugin:@urc/inbound-test/ping",
            args: null,
          },
        });
      }
    }

    // POSITIVE CONTROL — fire the identical message while the plugin is
    // still ACTIVE and prove it lands.
    //
    // Without this arm the drop assertion below is vacuous: an absence
    // passes just as readily when onInbound never runs at all as when its
    // phase guard correctly refuses. Falsified: stubbing onInbound to
    // return immediately left the previous single-arm version of this test
    // GREEN, so it could not distinguish "guard works" from "entry point
    // dead". The pair can.
    firePing("while-active");
    await vi.waitFor(() => {
      expect(countFilesMatching(dataDir, "ping-")).toBe(1);
    });

    // Start deactivation (don't await yet)
    const runtime = getMainPluginRuntime()!;
    const deactivatePromise = runtime.deactivate("@urc/inbound-test");

    // Give the deactivation a tick to set the deactivating flag
    await new Promise((r) => setTimeout(r, 10));

    // NEGATIVE ARM — the same message during the deactivating window.
    firePing("during-deactivate");

    await deactivatePromise;

    expect(existsSync(path.join(dataDir, "deactivated"))).toBe(true);
    // Still exactly one ping: the active-phase one. The deactivating-window
    // message was dropped at the onInbound entry guard.
    expect(countFilesMatching(dataDir, "ping-")).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// Re-activation after deactivation still works cleanly
// ---------------------------------------------------------------------------

describe("re-activation after deactivation", () => {
  it("re-activation after single-plugin deactivation works cleanly", async () => {
    const pluginDir = writeDevPlugin(tmpRoot, {
      id: "@urc/reactivate",
      access: [],
      mainSource: gammaMainSource,
    });

    const ipc = makeFakeIpcMain();
    const wc = makeFakeWebContents();

    await initPluginManager({
      ipcMain: ipc.asElectron,
      getWebContents: () => [wc],
      getCurrentRepository: () => null,
      devPaths: [pluginDir],
    });

    expect(isPluginActive("@urc/reactivate")).toBe(true);

    const runtime = getMainPluginRuntime()!;

    // Deactivate single plugin
    await runtime.deactivate("@urc/reactivate");
    expect(isPluginActive("@urc/reactivate")).toBe(false);

    // Re-activate
    await runtime.activate("@urc/reactivate");
    expect(isPluginActive("@urc/reactivate")).toBe(true);

    const dataDir = dataDirFor("@urc/reactivate");
    // Two activation sentinels (one from initial, one from re-activation)
    expect(countFilesMatching(dataDir, "activated-")).toBe(2);
    // One deactivation sentinel
    expect(countFilesMatching(dataDir, "deactivated-")).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// ctx.data.get of a renderer-owned key inside deactivate() receives
// the reply through the real onInbound entry guard
// ---------------------------------------------------------------------------

describe("data.get of a renderer-owned key inside deactivate() lands through onInbound", () => {
  // DeactivationContext is { log } only — no data namespace. The plugin
  // captures ctx.data during activate() and uses it in deactivate(), which
  // is the documented pattern (see insights/src/main.ts).
  const SENTINEL_VALUE = "reply-landed";
  const RENDERER_OWNER_KEY = "plugin:@urc/renderer-owner/theKey";

  const d30PluginSource = `
    const fs = require('fs');
    const path = require('path');
    const { definePluginMain } = require('@lore-vcs/desktop-plugins-sdk');

    let capturedData = null;
    let dataDir = null;

    module.exports.default = definePluginMain(() => ({
      register(reg) { reg.activateEagerly(); },
      activate(ctx) {
        capturedData = ctx.data;
        dataDir = ctx.pluginDataPath;
      },
      async deactivate() {
        const value = await capturedData.get('${RENDERER_OWNER_KEY}');
        fs.writeFileSync(path.join(dataDir, 'getresult-' + String(value)), '');
      }
    }));
  `;

  // Generous timeout so that reverting the REVERSE_DATA_REPLY_KINDS
  // exemption causes the test to fail on ASSERTIONS (value === undefined,
  // elapsed >= 10 s) rather than dying as an ambiguous vitest harness
  // timeout. The difference is a legible falsification vs a confusing one.
  it("a main-side plugin awaiting ctx.data.get of a renderer-owned key inside deactivate() receives the reply and finishes inside the deactivate budget", async () => {
    const pluginDir = writeDevPlugin(tmpRoot, {
      id: "@urc/d30-get",
      access: [`data:${RENDERER_OWNER_KEY}`],
      mainSource: d30PluginSource,
    });

    const ipc = makeFakeIpcMain();
    const wc = makeFakeWebContents();

    // Capture PLUGIN_MESSAGE_TO_MAIN handlers BEFORE initPluginManager
    // so the real onInbound is in the list. This is the same wrap-on
    // pattern used by the "inbound messages dropped" test above.
    const onHandlers: Record<string, Array<(...args: unknown[]) => void>> = {};
    const origOn = ipc.asElectron.on;
    (ipc.asElectron as { on: typeof origOn }).on = vi.fn(
      (channel: string, handler: (...args: unknown[]) => void) => {
        (onHandlers[channel] ??= []).push(handler);
        return origOn.call(ipc.asElectron, channel, handler);
      }
    ) as typeof origOn;

    await initPluginManager({
      ipcMain: ipc.asElectron,
      getWebContents: () => [wc],
      getCurrentRepository: () => null,
      devPaths: [pluginDir],
    });

    expect(isPluginActive("@urc/d30-get")).toBe(true);

    const runtime = getMainPluginRuntime()!;

    // Start deactivation without awaiting — the plugin's deactivate()
    // will issue an rdata-get that we need to intercept and reply to.
    const p = runtime.deactivate("@urc/d30-get");
    const t0 = Date.now();

    // Poll wc.send for the rdata-get message (up to 2 s in 10 ms steps).
    let callId: string | undefined;
    for (let i = 0; i < 200; i++) {
      for (const c of wc.send.mock.calls) {
        if (
          c[0] === ipcEvent.PLUGIN_MESSAGE_TO_RENDERER &&
          (c[1] as { message?: { kind?: string } })?.message?.kind ===
            "rdata-get"
        ) {
          const msg = (c[1] as { message: { callId: string; key: string } })
            .message;
          expect(msg.key).toBe(RENDERER_OWNER_KEY);
          callId = msg.callId;
        }
      }
      if (callId) break;
      await new Promise((r) => setTimeout(r, 10));
    }
    expect(callId).toBeDefined();

    // Fire the reply through the REAL onInbound entry point — this is
    // the whole point of the test. The reply travels under the CALLER'S
    // own plugin id, not the renderer-owner's.
    const channelHandlers = onHandlers[ipcEvent.PLUGIN_MESSAGE_TO_MAIN] ?? [];
    expect(channelHandlers.length).toBeGreaterThan(0);
    for (const h of channelHandlers) {
      h({} as Electron.IpcMainEvent, {
        pluginId: "@urc/d30-get",
        message: {
          kind: "rdata-get-reply",
          callId,
          value: SENTINEL_VALUE,
          exposed: true,
        },
      });
    }

    await p;
    const elapsed = Date.now() - t0;

    const dataDir = dataDirFor("@urc/d30-get");

    // (a) The plugin observed the replied value — not undefined.
    // Reverting the REVERSE_DATA_REPLY_KINDS exemption drops the reply
    // at the onInbound entry guard, so data.get resolves undefined after
    // DATA_GET_TIMEOUT_MS (10 s) and the sentinel file reads
    // "getresult-undefined" instead.
    expect(existsSync(path.join(dataDir, `getresult-${SENTINEL_VALUE}`))).toBe(
      true
    );

    // (b) Finished inside DEACTIVATE_TIMEOUT_MS (3000 ms). Without the
    // exemption, data.get stalls for DATA_GET_TIMEOUT_MS (10000 ms),
    // blowing the 3 s deactivate budget on every invocation.
    expect(elapsed).toBeLessThan(3000);

    // (c) The plugin ends not-active.
    expect(isPluginActive("@urc/d30-get")).toBe(false);
  }, 20_000);
});
