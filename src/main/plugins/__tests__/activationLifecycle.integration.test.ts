// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Activation and teardown concurrency through the real MainPluginRuntime:
// re-entrant wakes and cycles, deactivate() overrunning its timeout, shutdown
// racing an in-flight activation, Phase A timing, and eager activation order.
// Plugins are real modules on disk; nothing below the runtime is stubbed.

import { mkdirSync, realpathSync, rmSync, writeFileSync } from "fs";
import os from "os";
import path from "path";

import { ipcEvent } from "@shared/ipcEvents";
import { resolveUserPluginsRoot } from "@shared/plugins/pluginsRoot";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type * as OsModuleNs from "os";

type OsModule = typeof OsModuleNs;

const hostVersion = "1.3.0";
let tmpRoot: string;
let userDataDir: string;

vi.mock("electron", () => ({
  app: {
    getVersion: () => hostVersion,
    getAppPath: () => path.join(tmpRoot, "app"),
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
  const fns = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };
  return { default: fns, ...fns };
});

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
    memoryStore.set(input.id, {
      id: input.id,
      source: input.source,
      path: input.path,
      version: (input.manifest.version as string | undefined) ?? "",
      enabled: input.enabled !== false,
      userDisabled: memoryStore.get(input.id)?.userDisabled ?? false,
      error: input.error ?? null,
      manifest: input.manifest,
    });
  },
  markMissing: vi.fn(),
  markErrored(id: string, error: string | null) {
    const row = memoryStore.get(id);
    if (row) row.error = error;
  },
  setEnabled: vi.fn(),
  setUserDisabled(id: string, userDisabled: boolean) {
    const row = memoryStore.get(id);
    if (row) row.userDisabled = userDisabled;
  },
  deletePlugin(id: string) {
    memoryStore.delete(id);
  },
  getAll: () => Array.from(memoryStore.values()),
  getById: (id: string) => memoryStore.get(id) ?? null,
}));

const { initPluginManager, shutdownPlugins } = await import("../pluginManager");
const { getMainPluginRuntime } = await import("../MainPluginRuntime");
const { DEACTIVATE_TIMEOUT_MS } = await import("../pluginLoader");
const electronLog = (await import("electron-log")).default as unknown as {
  warn: ReturnType<typeof vi.fn>;
  debug: ReturnType<typeof vi.fn>;
};

const A = "@cyc/alpha";
const B = "@cyc/beta";
const C = "@cyc/gamma";
const T = "@cyc/target";
const IDS = [A, B, C, T];

type PluginCtx = {
  commands: { call(key: string, args: unknown): Promise<unknown> };
  data: {
    get(key: string): Promise<unknown>;
    expose(key: string, initial: unknown): unknown;
  };
};

// Per-test behaviour, read by the fixture modules at call time.
type Lifecycle = {
  hooks: Record<
    string,
    {
      activate?: (ctx: PluginCtx) => unknown;
      deactivate?: (ctx: PluginCtx) => unknown;
      noDomain?: boolean;
    }
  >;
  ctx: Record<string, PluginCtx>;
  activations: Record<string, number>;
  deactivations: Record<string, number>;
};
const L = (): Lifecycle =>
  (globalThis as unknown as { __lifecycle: Lifecycle }).__lifecycle;

// The domain is registered only after the activate hook completes, so a call
// made from inside the hook finds this plugin with no domains and must wake it.
function pluginSource(id: string, eager: boolean, preamble = ""): string {
  return `
    ${preamble}
    const { definePluginMain, defineDomain } = require('@lore-vcs/desktop-plugins-sdk');
    const id = ${JSON.stringify(id)};
    const L = () => globalThis.__lifecycle;
    const hooks = () => L().hooks[id] || {};
    const domain = defineDomain({
      source: 'plugin',
      commands: { ${JSON.stringify(`plugin:${id}/ping`)}: () => 'pong' },
    });
    module.exports.default = definePluginMain(() => ({
      register(reg) { ${eager ? "reg.activateEagerly();" : ""} },
      async activate(ctx) {
        L().ctx[id] = ctx;
        L().activations[id] = (L().activations[id] || 0) + 1;
        if (hooks().activate) await hooks().activate(ctx);
        if (!hooks().noDomain) ctx.register(domain);
      },
      async deactivate() {
        L().deactivations[id] = (L().deactivations[id] || 0) + 1;
        if (hooks().deactivate) await hooks().deactivate(L().ctx[id]);
      },
    }));
  `;
}

function writeDevPlugin(id: string, source: string): string {
  const dir = path.join(tmpRoot, "dev", ...id.split("/"));
  mkdirSync(path.join(dir, "dist"), { recursive: true });
  writeFileSync(
    path.join(dir, "package.json"),
    JSON.stringify({
      name: id,
      version: "0.1.0",
      engines: { lore: `^${hostVersion}` },
      plugin: {
        main: "dist/main.js",
        access: IDS.filter((other) => other !== id).flatMap((other) => [
          `call:plugin:${other}/ping`,
          `data:plugin:${other}/key`,
        ]),
      },
    })
  );
  writeFileSync(path.join(dir, "dist", "main.js"), source);
  return dir;
}

function makeFakeWebContents(): Electron.WebContents & {
  send: ReturnType<typeof vi.fn>;
} {
  return {
    send: vi.fn(),
    isDestroyed: () => false,
  } as unknown as Electron.WebContents & { send: ReturnType<typeof vi.fn> };
}

async function start(
  plugins: Array<{ id: string; eager: boolean; preamble?: string }>,
  wc = makeFakeWebContents()
) {
  await initPluginManager({
    ipcMain: {
      handle: vi.fn(),
      removeHandler: vi.fn(),
      on: vi.fn(),
      off: vi.fn(),
      removeAllListeners: vi.fn(),
    } as unknown as Electron.IpcMain,
    getWebContents: () => [wc],
    getCurrentRepository: () => null,
    devPaths: plugins.map((p) =>
      writeDevPlugin(p.id, pluginSource(p.id, p.eager, p.preamble))
    ),
    // fs.watch on the fixtures would otherwise reload them mid-test.
    createDevWatcher: () => ({ close: vi.fn() }),
  });
  return { runtime: getMainPluginRuntime()!, wc };
}

// Under fake setTimeout: keeps advancing past the deactivate timeout while
// yielding to real I/O (realpath, require), so a timer created after an
// async fs step still fires.
async function settleThroughTimeouts<T>(p: Promise<T>): Promise<T> {
  let done = false;
  const tracked = p.finally(() => {
    done = true;
  });
  while (!done) {
    await vi.advanceTimersByTimeAsync(DEACTIVATE_TIMEOUT_MS);
    await new Promise((resolve) => setImmediate(resolve));
  }
  return tracked;
}

const HUNG = Symbol("hung");
function within<T>(p: Promise<T>, ms: number): Promise<T | typeof HUNG> {
  let timer: NodeJS.Timeout | undefined;
  return Promise.race([
    p,
    new Promise<typeof HUNG>((resolve) => {
      timer = setTimeout(() => resolve(HUNG), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

function errorOf(id: string): string | undefined {
  return getMainPluginRuntime()
    ?.listRecords()
    .find((r) => r.id === id)?.error;
}

// The plugin's own command through a ctx captured in activate(): "pong" while
// the bridge and domain live, the bridge's disposed error once it is gone.
function callOwn(id: string): Promise<string> {
  return L()
    .ctx[id].commands.call(`plugin:${id}/ping`, null)
    .then(
      (v) => String(v),
      (e: Error) => e.message
    );
}

beforeEach(() => {
  const raw = path.join(
    os.tmpdir(),
    `urc-lifecycle-${Date.now()}-${Math.random().toString(36).slice(2)}`
  );
  mkdirSync(raw, { recursive: true });
  // assertLinkableDir compares against the realpath (macOS /private/var).
  tmpRoot = realpathSync(raw);
  userDataDir = path.join(tmpRoot, "userData");
  mkdirSync(userDataDir, { recursive: true });
  mkdirSync(path.join(tmpRoot, "app"), { recursive: true });
  mkdirSync(resolveUserPluginsRoot(path.join(tmpRoot, "appData")), {
    recursive: true,
  });
  memoryStore.clear();
  (globalThis as unknown as { __lifecycle: Lifecycle }).__lifecycle = {
    hooks: {},
    ctx: {},
    activations: {},
    deactivations: {},
  };
  electronLog.warn.mockClear();
  electronLog.debug.mockClear();
});

afterEach(async () => {
  vi.useRealTimers();
  await within(
    shutdownPlugins().catch(() => {}),
    DEACTIVATE_TIMEOUT_MS * 2
  );
  delete (globalThis as { __lifecycle?: unknown }).__lifecycle;
  rmSync(tmpRoot, { recursive: true, force: true });
});

describe("activation cycles", () => {
  // A awaits once before calling C, so A's activation is already published
  // when C calls back; before the fix that call awaited A's own in-flight
  // activation and plugin boot never finished.
  it("A -> C -> A is refused with the chain instead of hanging boot", async () => {
    L().hooks[A] = {
      activate: async (ctx) => {
        await null;
        await ctx.commands.call(`plugin:${C}/ping`, null);
      },
    };
    L().hooks[C] = {
      activate: (ctx) => ctx.commands.call(`plugin:${A}/ping`, null),
    };

    const outcome = await within(
      start([
        { id: A, eager: true },
        { id: C, eager: false },
      ]),
      2000
    );

    expect(outcome).not.toBe(HUNG);
    const runtime = getMainPluginRuntime()!;
    expect(errorOf(C)).toContain(`activation cycle: ${A} -> ${C} -> ${A}`);
    expect(runtime.getPhase(A)).toBe("loaded");
    expect(runtime.getPhase(C)).toBe("loaded");
    expect(Object.keys(runtime.activating)).toEqual([]);
  });

  // With no await before the first call the whole chain runs synchronously
  // inside A's activation. It must still hit the runtime's refusal rather
  // than start a second activation of A over the live one.
  it("a fully synchronous A -> C -> A runs A's activation once", async () => {
    L().hooks[A] = {
      activate: (ctx) => ctx.commands.call(`plugin:${C}/ping`, null),
    };
    L().hooks[C] = {
      activate: (ctx) => ctx.commands.call(`plugin:${A}/ping`, null),
    };

    const { runtime } = await start([
      { id: A, eager: true },
      { id: C, eager: false },
    ]);

    expect(runtime.getActivationEpoch(A)).toBe(1);
    expect(L().activations[A]).toBe(1);
    expect(errorOf(C)).toContain(`activation cycle: ${A} -> ${C} -> ${A}`);
  });

  it("a plugin that handles the refusal finishes activating, and so does its caller", async () => {
    let caught = "";
    L().hooks[A] = {
      activate: async (ctx) => {
        await null;
        await ctx.commands.call(`plugin:${C}/ping`, null);
      },
    };
    L().hooks[C] = {
      activate: async (ctx) => {
        try {
          await ctx.commands.call(`plugin:${A}/ping`, null);
        } catch (e) {
          caught = (e as Error).message;
        }
      },
    };

    const { runtime } = await start([
      { id: A, eager: true },
      { id: C, eager: false },
    ]);

    expect(caught).toContain(`activation cycle: ${A} -> ${C} -> ${A}`);
    expect(runtime.getPhase(A)).toBe("active");
    expect(runtime.getPhase(C)).toBe("active");
  });

  // The refused wake is C's, two hops down: B's call back to C, while A,
  // which started the chain, is not part of the loop.
  it("a cycle below the root (A -> C -> B -> C) names only the loop", async () => {
    L().hooks[A] = {
      activate: (ctx) => ctx.commands.call(`plugin:${C}/ping`, null),
    };
    L().hooks[C] = {
      activate: async (ctx) => {
        await null;
        await ctx.commands.call(`plugin:${B}/ping`, null);
      },
    };
    L().hooks[B] = {
      activate: (ctx) => ctx.commands.call(`plugin:${C}/ping`, null),
    };

    const outcome = await within(
      start([
        { id: A, eager: true },
        { id: B, eager: false },
        { id: C, eager: false },
      ]),
      2000
    );

    expect(outcome).not.toBe(HUNG);
    expect(errorOf(B)).toContain(`activation cycle: ${C} -> ${B} -> ${C}`);
    expect(Object.keys(getMainPluginRuntime()!.activating)).toEqual([]);
  });

  // ctx.data.get on a foreign key wakes its owner too; that wake must carry
  // the caller like a command does, or this loop hangs.
  it("a cycle through ctx.data.get is refused like one through commands", async () => {
    let caught = "";
    L().hooks[A] = {
      activate: async (ctx) => {
        await null;
        await ctx.data.get(`plugin:${C}/key`);
      },
    };
    L().hooks[C] = {
      activate: async (ctx) => {
        try {
          await ctx.commands.call(`plugin:${A}/ping`, null);
        } catch (e) {
          caught = (e as Error).message;
        }
        ctx.data.expose("key", 1);
      },
    };

    const outcome = await within(
      start([
        { id: A, eager: true },
        { id: C, eager: false },
      ]),
      2000
    );

    expect(outcome).not.toBe(HUNG);
    expect(caught).toContain(`activation cycle: ${A} -> ${C} -> ${A}`);
    expect(getMainPluginRuntime()!.getPhase(A)).toBe("active");
  });

  it("concurrent wakes of one dormant plugin share a single activation", async () => {
    L().hooks[T] = {
      activate: async () => {
        await null;
      },
    };
    const { runtime } = await start([{ id: T, eager: false }]);

    const results = await Promise.all([
      runtime.wakePlugin(T),
      runtime.wakePlugin(T),
    ]);

    expect(results).toEqual([true, true]);
    expect(L().activations[T]).toBe(1);
    expect(runtime.getActivationEpoch(T)).toBe(1);
  });

  // A's activate() throws; its deactivate() calls dormant B, whose activate()
  // calls back into A. A is still inside its failing activation, so that wake
  // used to wait out the full deactivate timeout.
  it("a failed activation whose cleanup wakes a plugin that wakes it back does not stall", async () => {
    L().hooks[A] = {
      noDomain: true,
      activate: () => {
        throw new Error("boom");
      },
      deactivate: (ctx) => ctx.commands.call(`plugin:${B}/ping`, null),
    };
    L().hooks[B] = {
      activate: (ctx) => ctx.commands.call(`plugin:${A}/ping`, null),
    };

    const outcome = await within(
      start([
        { id: A, eager: true },
        { id: B, eager: false },
      ]),
      DEACTIVATE_TIMEOUT_MS / 2
    );

    expect(outcome).not.toBe(HUNG);
    expect(errorOf(A)).toContain("boom");
    expect(errorOf(B)).toContain(`activation cycle: ${A} -> ${B} -> ${A}`);
  });

  it("a teardown whose deactivate() wakes a plugin that wakes it back does not stall", async () => {
    L().hooks[A] = {
      noDomain: true,
      deactivate: (ctx) =>
        ctx.commands.call(`plugin:${B}/ping`, null).catch(() => {}),
    };
    L().hooks[B] = {
      activate: (ctx) => ctx.commands.call(`plugin:${A}/ping`, null),
    };
    const { runtime } = await start([
      { id: A, eager: true },
      { id: B, eager: false },
    ]);

    const outcome = await within(
      runtime.deactivate(A),
      DEACTIVATE_TIMEOUT_MS / 2
    );

    expect(outcome).not.toBe(HUNG);
    expect(errorOf(B)).toContain(`activation cycle: ${A} -> ${B} -> ${A}`);
  });
});

describe("deactivate() overrunning its timeout", () => {
  function holdDeactivate(id: string): () => void {
    let release!: () => void;
    L().hooks[id] = {
      ...L().hooks[id],
      deactivate: () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    };
    // Single use: the hook is removed on release, so a later teardown of the
    // re-activated plugin (shutdown in afterEach) is not held as well.
    return () => {
      delete L().hooks[id].deactivate;
      release();
    };
  }

  it("keeps the plugin deactivating and unwakeable until deactivate() settles", async () => {
    const { runtime } = await start([{ id: A, eager: true }]);
    const release = holdDeactivate(A);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

    await settleThroughTimeouts(runtime.deactivate(A));

    expect(runtime.getPhase(A)).toBe("deactivating");
    expect(await runtime.wakePlugin(A)).toBe(false);
    expect(await callOwn(A)).not.toMatch(/disposed/);

    release();
    await vi.waitFor(() => expect(runtime.getPhase(A)).toBe("loaded"));
    expect(await callOwn(A)).toMatch(/disposed/);
    expect(await runtime.wakePlugin(A)).toBe(true);
    expect(L().activations[A]).toBe(2);
  });

  it("holds a failed activation's plugin the same way while its cleanup runs", async () => {
    L().hooks[A] = {
      activate: () => {
        throw new Error("boom");
      },
    };
    const release = holdDeactivate(A);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

    const { runtime } = await settleThroughTimeouts(
      start([{ id: A, eager: true }])
    );

    expect(runtime.getPhase(A)).toBe("deactivating");
    expect(await callOwn(A)).not.toMatch(/disposed/);
    await runtime.reload(A);
    expect(L().activations[A]).toBe(1);
    expect(memoryStore.get(A)?.error).toMatch(/still shutting down/);

    release();
    await vi.waitFor(() => expect(callOwn(A)).resolves.toMatch(/disposed/));
  });

  it("does not load a second instance on reload while the first is still running", async () => {
    const { runtime } = await start([{ id: A, eager: true }]);
    const release = holdDeactivate(A);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

    await settleThroughTimeouts(runtime.reload(A));

    expect(L().activations[A]).toBe(1);
    expect(runtime.active[A]).toBeUndefined();
    expect(memoryStore.get(A)?.error).toMatch(/still shutting down/);

    release();
    vi.useRealTimers();
    await vi.waitFor(() => expect(memoryStore.get(A)).toBeDefined());
    await runtime.reload(A);
    expect(runtime.getPhase(A)).toBe("active");
    expect(L().activations[A]).toBe(2);
  });

  it("refuses enable() while pending, and shutdown disposes the bridge anyway", async () => {
    const { runtime } = await start([{ id: A, eager: true }]);
    holdDeactivate(A);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

    await settleThroughTimeouts(runtime.disable(A));

    await expect(runtime.enable(A)).rejects.toThrow(/still shutting down/);
    expect(await callOwn(A)).not.toMatch(/disposed/);

    await shutdownPlugins();
    expect(await callOwn(A)).toMatch(/disposed/);
  });
});

describe("shutdown() and in-flight activations", () => {
  function gateActivate(id: string, fail = false): () => void {
    let open!: () => void;
    L().hooks[id] = {
      activate: async () => {
        await new Promise<void>((resolve) => {
          open = resolve;
        });
        if (fail) throw new Error("boom");
      },
    };
    return () => open();
  }

  it("waits for an activation in flight and tears it down", async () => {
    const open = gateActivate(T);
    const { runtime } = await start([{ id: T, eager: false }]);

    const waking = runtime.wakePlugin(T);
    const stopping = shutdownPlugins();
    open();
    await stopping;
    await waking;

    expect(L().deactivations[T]).toBe(1);
    expect(runtime.getPhase(T)).toBe("dead");
    expect(runtime.active[T]).toBeUndefined();
  });

  it("lets a failing activation finish its deactivate() before disposing the bridge", async () => {
    const open = gateActivate(T, true);
    let seenInDeactivate = "";
    L().hooks[T].deactivate = async () => {
      seenInDeactivate = await callOwn(T);
    };
    const { runtime } = await start([{ id: T, eager: false }]);

    const waking = runtime.wakePlugin(T);
    const stopping = shutdownPlugins();
    open();
    await stopping;
    await waking;

    expect(L().deactivations[T]).toBe(1);
    expect(seenInDeactivate).not.toMatch(/disposed/);
  });

  it("does not wait past the deactivate timeout for an activate() that never settles", async () => {
    L().hooks[T] = { activate: () => new Promise(() => {}) };
    const { runtime } = await start([{ id: T, eager: false }]);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

    void runtime.wakePlugin(T);
    expect(L().activations[T]).toBe(1);
    let stopped = false;
    void shutdownPlugins().then(() => {
      stopped = true;
    });
    await vi.advanceTimersByTimeAsync(DEACTIVATE_TIMEOUT_MS);

    expect(stopped).toBe(true);
  });

  it("does not resume a wake that was queued behind a teardown once shutdown began", async () => {
    let release!: () => void;
    L().hooks[A] = {
      deactivate: () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    };
    const { runtime } = await start([{ id: A, eager: true }]);

    const deactivating = runtime.deactivate(A);
    await vi.waitFor(() => expect(release).toBeTypeOf("function"));
    const waking = runtime.wakePlugin(A);
    const stopping = shutdownPlugins();
    release();
    await Promise.all([deactivating, stopping]);

    expect(await waking).toBe(false);
    expect(L().activations[A]).toBe(1);
  });

  // T outlives the bounded wait and succeeds while shutdown is still tearing
  // down A, i.e. after the `active` snapshot but before phases are dead.
  it("tears down an activation that settles while shutdown is deactivating others", async () => {
    let releaseA!: () => void;
    L().hooks[A] = {
      deactivate: () =>
        new Promise<void>((resolve) => {
          releaseA = resolve;
        }),
    };
    const openT = gateActivate(T);
    const { runtime } = await start([
      { id: A, eager: true },
      { id: T, eager: false },
    ]);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

    void runtime.wakePlugin(T);
    const stopping = shutdownPlugins();
    await vi.advanceTimersByTimeAsync(DEACTIVATE_TIMEOUT_MS);
    await vi.waitFor(() => expect(L().deactivations[A]).toBe(1));

    openT();
    await vi.waitFor(() => expect(L().deactivations[T]).toBe(1));
    releaseA();
    await stopping;

    expect(runtime.active[T]).toBeUndefined();
  });

  it("keeps a post-snapshot activation's bridge alive until its deactivate() settles", async () => {
    let releaseA!: () => void;
    let releaseT!: () => void;
    let seenInDeactivate = "";
    L().hooks[A] = {
      deactivate: () =>
        new Promise<void>((resolve) => {
          releaseA = resolve;
        }),
    };
    const openT = gateActivate(T);
    L().hooks[T].deactivate = async () => {
      await new Promise<void>((resolve) => {
        releaseT = resolve;
      });
      seenInDeactivate = await callOwn(T);
    };
    const { runtime } = await start([
      { id: A, eager: true },
      { id: T, eager: false },
    ]);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

    void runtime.wakePlugin(T);
    let stopped = false;
    const stopping = shutdownPlugins().then(() => {
      stopped = true;
    });
    await vi.advanceTimersByTimeAsync(DEACTIVATE_TIMEOUT_MS);
    await vi.waitFor(() => expect(L().deactivations[A]).toBe(1));
    openT();
    await vi.waitFor(() => expect(L().deactivations[T]).toBe(1));

    releaseA();
    await vi.advanceTimersByTimeAsync(0);
    expect(stopped).toBe(false);

    releaseT();
    await stopping;
    expect(seenInDeactivate).toBe("pong");
  });

  // shutdown()'s sweep of Phase A records already disposed this bridge while
  // the activation was in flight; the overrun afterwards must not revive it.
  it("a failed activation whose cleanup overruns after shutdown ends with its bridge disposed", async () => {
    const openT = gateActivate(T, true);
    L().hooks[T].deactivate = () => new Promise(() => {});
    const { runtime } = await start([{ id: T, eager: false }]);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

    const waking = runtime.wakePlugin(T);
    await settleThroughTimeouts(shutdownPlugins());
    openT();
    await settleThroughTimeouts(waking);

    expect(L().deactivations[T]).toBe(1);
    expect(await callOwn(T)).toMatch(/disposed/);
  });

  it("refuses to start an activation once shutdown has begun", async () => {
    const { runtime } = await start([{ id: T, eager: false }]);

    const stopping = shutdownPlugins();
    const woke = await runtime.wakePlugin(T);
    await stopping;

    expect(woke).toBe(false);
    expect(L().activations[T]).toBeUndefined();
  });
});

describe("Phase A timing", () => {
  it("logs each plugin's Phase A time and warns when one is slow", async () => {
    await start([
      { id: A, eager: false },
      {
        id: B,
        eager: false,
        preamble:
          "const until = Date.now() + 150; while (Date.now() < until) {}",
      },
    ]);

    const warns = electronLog.warn.mock.calls.map((c) => String(c[0]));
    const debugs = electronLog.debug.mock.calls.map((c) => String(c[0]));
    const timings = [...warns, ...debugs];
    expect(warns.some((m) => m.startsWith(`[${B}] phase-a-ms=`))).toBe(true);
    expect(timings.some((m) => m.startsWith(`[${A}] phase-a-ms=`))).toBe(true);
  });
});

describe("eager activation order", () => {
  // No renderer-registration barrier, by decision: an eager backend is active
  // before start() returns, with no renderer having asked for anything.
  it("activates eager backends inside start(), without waiting for the renderer", async () => {
    const { runtime, wc } = await start([{ id: A, eager: true }]);

    expect(runtime.getPhase(A)).toBe("active");
    expect(
      wc.send.mock.calls.some(
        (c) =>
          c[0] === ipcEvent.PLUGIN_ACTIVATED &&
          (c[1] as { pluginId: string }).pluginId === A
      )
    ).toBe(true);
    expect(L().activations[A]).toBe(1);
  });
});
