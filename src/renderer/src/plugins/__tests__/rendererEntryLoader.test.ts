// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { defineJsComponent, lazySlot } from "@lore-vcs/desktop-plugins-sdk";
import { definePluginRenderer } from "@lore-vcs/desktop-plugins-sdk/renderer";
import { configureStore } from "@reduxjs/toolkit";
import { forwardRef, lazy, memo } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  __resetContributionRegistryForTests,
  contributionRegistry,
} from "../contributionRegistry";
import { loadRendererEntries as loadWithRealImport } from "../rendererEntryLoader";
import { RendererPluginRuntime } from "../RendererPluginRuntime";
import { importRendererEntry, setRendererImport } from "./rendererImportSeam";

import type {
  InstalledPluginEntry,
  LoadRendererEntriesOpts,
} from "../rendererEntryLoader";
import type { RendererIpcBridge } from "../RendererPluginRuntime";

// Mock pluginPathRegistry so the dev-mode pre-flight check in the loader
// sees seeded paths and doesn't fire ordering-violation errors.
vi.mock("../pluginPathRegistry", () => ({
  getPluginPath: (id: string) => `/mock/path/${id}`,
  setPluginPaths: vi.fn(),
  setPluginPath: vi.fn(),
  removePluginPath: vi.fn(),
}));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeIpc(): RendererIpcBridge {
  return {
    invoke: vi.fn().mockResolvedValue(undefined),
    send: vi.fn(),
    on: vi.fn(),
    off: vi.fn(),
  };
}

function makeBrandedEntry(registerFn: () => undefined) {
  return definePluginRenderer(() => ({ register: registerFn }));
}

function findWarning(
  spy: { mock: { calls: unknown[][] } },
  needle: string
): unknown[] | undefined {
  return spy.mock.calls.find(
    (c) => typeof c[0] === "string" && c[0].includes(needle)
  );
}

// Every case here drives module resolution through setRendererImport, so the
// seam is injected once rather than threaded through each call site. Cases
// that exercise opts pass theirs through unchanged.
function loadRendererEntries(
  installedPlugins: readonly InstalledPluginEntry[],
  opts?: LoadRendererEntriesOpts
): Promise<void> {
  return loadWithRealImport(installedPlugins, {
    ...opts,
    importFn: importRendererEntry,
  });
}

// ---------------------------------------------------------------------------
// Test-level setup
// ---------------------------------------------------------------------------

let originalDev: boolean;

beforeEach(() => {
  originalDev = import.meta.env.DEV;
  (import.meta.env as unknown as { DEV: boolean }).DEV = true;
});

afterEach(() => {
  (import.meta.env as unknown as { DEV: boolean }).DEV = originalDev;
  setRendererImport(null);
  __resetContributionRegistryForTests();
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// 1. Only plugins declaring `renderer` are imported; register() runs.
// ---------------------------------------------------------------------------

describe("rendererEntryLoader — selective import", () => {
  it("imports only plugins with a renderer field and calls register()", async () => {
    const registerA = vi.fn(() => undefined as undefined);
    const entryA = makeBrandedEntry(registerA);

    const importFn = vi.fn().mockResolvedValue({ default: entryA });
    setRendererImport(importFn);

    const plugins: InstalledPluginEntry[] = [
      {
        pluginId: "@test/with-renderer",
        access: [],
        renderer: "dist/renderer.js",
      },
      { pluginId: "@test/no-renderer", access: [] },
    ];

    await loadRendererEntries(plugins);

    expect(importFn).toHaveBeenCalledTimes(1);
    expect(registerA).toHaveBeenCalledTimes(1);
    // register() receives the (empty) registrar object.
    expect(registerA).toHaveBeenCalledWith(expect.any(Object));
  });
});

// ---------------------------------------------------------------------------
// 2. register() runs at boot with no backend activated.
// ---------------------------------------------------------------------------

describe("rendererEntryLoader — no backend activation", () => {
  it("register() runs without triggering any activation IPC", async () => {
    const registerFn = vi.fn(() => undefined as undefined);
    const entry = makeBrandedEntry(registerFn);

    const importFn = vi.fn().mockResolvedValue({ default: entry });
    setRendererImport(importFn);

    const ipc = makeIpc();
    const w = globalThis as unknown as {
      window: Record<string, unknown>;
    };
    w.window.electron = { ipcRenderer: ipc };

    ipc.invoke = vi.fn().mockResolvedValue({
      activePlugins: [],
      pluginPaths: { "@test/plugin": "/abs/path" },
      installedPlugins: [
        { pluginId: "@test/plugin", access: [], renderer: "dist/renderer.js" },
      ],
    });

    const runtime = new RendererPluginRuntime({
      ipcRenderer: ipc,
      importRendererEntry,
    });
    const store = configureStore({
      reducer: (state = {}) => state,
      middleware: (gdm) => gdm().concat(runtime.middlewares),
    });
    runtime.bindStore(store);
    await runtime.start();

    expect(registerFn).toHaveBeenCalledTimes(1);

    // No activation-related IPC should have been sent (no wakePlugin,
    // no PLUGIN_ACTIVATED_ACK, no port requests).
    const sendCalls = (ipc.send as ReturnType<typeof vi.fn>).mock.calls;
    const activationSends = sendCalls.filter(
      (c: unknown[]) =>
        c[0] === "plugin:activated:ack" || c[0] === "plugin:wake"
    );
    expect(activationSends).toHaveLength(0);

    const invokeCalls = (ipc.invoke as ReturnType<typeof vi.fn>).mock.calls;
    const activationInvokes = invokeCalls.filter(
      (c: unknown[]) => c[0] === "plugin:request-port" || c[0] === "plugin:wake"
    );
    expect(activationInvokes).toHaveLength(0);

    await runtime.shutdown();
  });
});

// ---------------------------------------------------------------------------
// 3. Simulated reload re-runs every plugin's register().
// ---------------------------------------------------------------------------

describe("rendererEntryLoader — reload", () => {
  it("re-runs register() on a second start() cycle", async () => {
    const registerFn = vi.fn(() => undefined as undefined);
    const entry = makeBrandedEntry(registerFn);

    const importFn = vi.fn().mockResolvedValue({ default: entry });
    setRendererImport(importFn);

    const ipc = makeIpc();
    const w = globalThis as unknown as {
      window: Record<string, unknown>;
    };
    w.window.electron = { ipcRenderer: ipc };

    ipc.invoke = vi.fn().mockResolvedValue({
      activePlugins: [],
      pluginPaths: { "@test/reload": "/abs/path" },
      installedPlugins: [
        { pluginId: "@test/reload", access: [], renderer: "dist/renderer.js" },
      ],
    });

    const runtime = new RendererPluginRuntime({
      ipcRenderer: ipc,
      importRendererEntry,
    });
    const store = configureStore({
      reducer: (state = {}) => state,
      middleware: (gdm) => gdm().concat(runtime.middlewares),
    });
    runtime.bindStore(store);

    // First boot cycle.
    await runtime.start();
    expect(registerFn).toHaveBeenCalledTimes(1);

    // Simulate renderer reload: shutdown then start again.
    await runtime.shutdown();
    runtime.bindStore(store);
    await runtime.start();
    expect(registerFn).toHaveBeenCalledTimes(2);

    // No activation IPC on either cycle — main-side state untouched.
    const sendCalls = (ipc.send as ReturnType<typeof vi.fn>).mock.calls;
    const activationSends = sendCalls.filter(
      (c: unknown[]) => c[0] === "plugin:activated:ack"
    );
    expect(activationSends).toHaveLength(0);

    await runtime.shutdown();
  });
});

// ---------------------------------------------------------------------------
// 4. A plugin whose register() throws does not prevent the next plugin.
// ---------------------------------------------------------------------------

describe("rendererEntryLoader — register() throws", () => {
  it("skips the throwing plugin and continues to the next", async () => {
    const throwingEntry = makeBrandedEntry(() => {
      throw new Error("register exploded");
    });
    const goodRegister = vi.fn(() => undefined as undefined);
    const goodEntry = makeBrandedEntry(goodRegister);

    // Concurrent imports: both resolve, but the first plugin's register()
    // throws. The mock returns the same value for each call index.
    const importFn = vi
      .fn()
      .mockResolvedValueOnce({ default: throwingEntry })
      .mockResolvedValueOnce({ default: goodEntry });
    setRendererImport(importFn);

    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    const plugins: InstalledPluginEntry[] = [
      { pluginId: "@test/bad", access: [], renderer: "dist/renderer.js" },
      { pluginId: "@test/good", access: [], renderer: "dist/renderer.js" },
    ];

    await loadRendererEntries(plugins);

    expect(goodRegister).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining("@test/bad"),
      expect.stringContaining("register exploded")
    );

    warnSpy.mockRestore();
  });
});

// ---------------------------------------------------------------------------
// 5. A plugin whose import() rejects does not prevent the next plugin.
// ---------------------------------------------------------------------------

describe("rendererEntryLoader — import() rejects", () => {
  it("skips the failing import and continues to the next", async () => {
    const goodRegister = vi.fn(() => undefined as undefined);
    const goodEntry = makeBrandedEntry(goodRegister);

    // Concurrent imports: the first rejects, the second resolves.
    const importFn = vi
      .fn()
      .mockRejectedValueOnce(new Error("network error"))
      .mockResolvedValueOnce({ default: goodEntry });
    setRendererImport(importFn);

    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    const plugins: InstalledPluginEntry[] = [
      {
        pluginId: "@test/broken-import",
        access: [],
        renderer: "dist/renderer.js",
      },
      { pluginId: "@test/good", access: [], renderer: "dist/renderer.js" },
    ];

    await loadRendererEntries(plugins);

    expect(goodRegister).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining("@test/broken-import"),
      expect.stringContaining("network error")
    );

    warnSpy.mockRestore();
  });
});

// ---------------------------------------------------------------------------
// 6. A module whose default export fails isPluginRendererEntry is skipped
//    with a clear log.
// ---------------------------------------------------------------------------

describe("rendererEntryLoader — brand check failure", () => {
  it("skips a module with an unbranded default export and logs a warning", async () => {
    // A module that coincidentally exports an object with a register key
    // but is NOT branded via definePluginRenderer.
    const unbranded = { register: () => undefined };

    const importFn = vi.fn().mockResolvedValue({ default: unbranded });
    setRendererImport(importFn);

    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    const plugins: InstalledPluginEntry[] = [
      { pluginId: "@test/fake", access: [], renderer: "dist/renderer.js" },
    ];

    await loadRendererEntries(plugins);

    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining("@test/fake"),
      expect.any(String)
    );
    // Verify the warning mentions the brand check.
    const brandWarning = (warnSpy.mock.calls as unknown[][]).find(
      (c) => typeof c[0] === "string" && c[0].includes("brand check")
    );
    expect(brandWarning).toBeDefined();

    warnSpy.mockRestore();
  });

  it("does not call register() on the unbranded export", async () => {
    const registerSpy = vi.fn(() => undefined);
    const unbranded = { register: registerSpy };

    const importFn = vi.fn().mockResolvedValue({ default: unbranded });
    setRendererImport(importFn);

    vi.spyOn(console, "warn").mockImplementation(() => {});

    await loadRendererEntries([
      { pluginId: "@test/fake", access: [], renderer: "dist/renderer.js" },
    ]);

    expect(registerSpy).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// 7. Dev-mode duration logging fires per plugin; does not fire in prod.
// ---------------------------------------------------------------------------

describe("rendererEntryLoader — dev-mode timing", () => {
  it("logs per-plugin import duration in dev mode", async () => {
    const entry = makeBrandedEntry(() => undefined as undefined);
    const importFn = vi.fn().mockResolvedValue({ default: entry });
    setRendererImport(importFn);

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    (import.meta.env as unknown as { DEV: boolean }).DEV = true;

    await loadRendererEntries([
      { pluginId: "@test/timed", access: [], renderer: "dist/renderer.js" },
    ]);

    const timingLog = (logSpy.mock.calls as unknown[][]).find(
      (c) =>
        typeof c[0] === "string" &&
        c[0].includes("[plugins] renderer entry loaded") &&
        c[0].includes("@test/timed") &&
        c[0].includes("ms=")
    );
    expect(timingLog).toBeDefined();

    logSpy.mockRestore();
  });

  it("does not log timing in production mode", async () => {
    const entry = makeBrandedEntry(() => undefined as undefined);
    const importFn = vi.fn().mockResolvedValue({ default: entry });
    setRendererImport(importFn);

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    (import.meta.env as unknown as { DEV: boolean }).DEV = false;

    await loadRendererEntries([
      { pluginId: "@test/timed", access: [], renderer: "dist/renderer.js" },
    ]);

    const timingLog = (logSpy.mock.calls as unknown[][]).find(
      (c) =>
        typeof c[0] === "string" &&
        c[0].includes("[plugins] renderer entry loaded")
    );
    expect(timingLog).toBeUndefined();

    logSpy.mockRestore();
  });
});

// ---------------------------------------------------------------------------
// 8. Summary line reports loaded count.
// ---------------------------------------------------------------------------

describe("rendererEntryLoader — summary", () => {
  it("logs a summary with loaded/total counts", async () => {
    const entry = makeBrandedEntry(() => undefined as undefined);
    const importFn = vi.fn().mockResolvedValue({ default: entry });
    setRendererImport(importFn);

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await loadRendererEntries([
      { pluginId: "@test/a", access: [], renderer: "dist/renderer.js" },
      { pluginId: "@test/b", access: [], renderer: "dist/renderer.js" },
      { pluginId: "@test/no-renderer", access: [] },
    ]);

    const summaryLog = (logSpy.mock.calls as unknown[][]).find(
      (c) =>
        typeof c[0] === "string" &&
        c[0].includes("[plugins] renderer entries: loaded 2 of 2")
    );
    expect(summaryLog).toBeDefined();

    logSpy.mockRestore();
  });

  // The skew being detected is "main sent pluginPaths but no
  // installedPlugins", which only an empty installedPlugins can show.
  it("warns when installedPlugins is empty but pluginPaths is non-empty", async () => {
    setRendererImport(vi.fn());

    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    await loadRendererEntries([], { pluginPathCount: 3 });

    expect(findWarning(warnSpy, "main/renderer version skew")).toBeDefined();

    warnSpy.mockRestore();
  });

  it("stays quiet when installedPlugins holds only main-process plugins", async () => {
    setRendererImport(vi.fn());

    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    await loadRendererEntries([{ pluginId: "@test/main-only", access: [] }], {
      pluginPathCount: 3,
    });

    expect(findWarning(warnSpy, "main/renderer version skew")).toBeUndefined();

    warnSpy.mockRestore();
  });

  it("stays quiet when main sent no pluginPaths at all", async () => {
    setRendererImport(vi.fn());

    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    await loadRendererEntries([], { pluginPathCount: 0 });

    expect(findWarning(warnSpy, "main/renderer version skew")).toBeUndefined();

    warnSpy.mockRestore();
  });
});

// ---------------------------------------------------------------------------
// 8b. The import seam: an opts argument, not a module-level setter, and the
//     timed real import() when it is omitted.
// ---------------------------------------------------------------------------

describe("rendererEntryLoader — import seam", () => {
  it("uses opts.importFn when supplied", async () => {
    const entry = makeBrandedEntry(() => undefined as undefined);
    const perCallImport = vi.fn().mockResolvedValue({ default: entry });
    // Deliberately point the shared seam somewhere else: opts.importFn must win.
    setRendererImport(vi.fn().mockRejectedValue(new Error("wrong seam")));

    await loadWithRealImport(
      [{ pluginId: "@test/seam", access: [], renderer: "dist/renderer.js" }],
      { importFn: perCallImport }
    );

    expect(perCallImport).toHaveBeenCalledTimes(1);
  });

  it("falls back to the real timed import() and reports its failure", async () => {
    // No importFn: the loader must use the production path. The URL cannot
    // resolve under vitest, so this lands on the import-failure branch —
    // which is the observable proof the default was used rather than a stub.
    const sendSpy = vi.fn();
    const w = globalThis as unknown as { window: Record<string, unknown> };
    w.window.electron = { ipcRenderer: { send: sendSpy, invoke: vi.fn() } };
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    await loadWithRealImport([
      { pluginId: "@test/real-import", access: [], renderer: "dist/nope.js" },
    ]);

    expect(sendSpy).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        pluginId: "@test/real-import",
        stage: "import",
      })
    );

    warnSpy.mockRestore();
  });
});

// ---------------------------------------------------------------------------
// 9. Concurrent imports: all fire in parallel, registration order matches
//    input order.
// ---------------------------------------------------------------------------

describe("rendererEntryLoader — concurrent imports", () => {
  it("fires imports concurrently and registers in input order", async () => {
    const order: string[] = [];
    const entryA = makeBrandedEntry(() => {
      order.push("a");
      return undefined;
    });
    const entryB = makeBrandedEntry(() => {
      order.push("b");
      return undefined;
    });

    // Both imports start immediately (concurrent). B resolves before A
    // to prove registration order is still A then B.
    let resolveA: (v: unknown) => void;
    const promiseA = new Promise((r) => {
      resolveA = r;
    });
    const importFn = vi
      .fn()
      .mockReturnValueOnce(promiseA)
      .mockResolvedValueOnce({ default: entryB });
    setRendererImport(importFn);

    const promise = loadRendererEntries([
      { pluginId: "@test/a", access: [], renderer: "dist/renderer.js" },
      { pluginId: "@test/b", access: [], renderer: "dist/renderer.js" },
    ]);

    // Both imports should have been called before either settles.
    expect(importFn).toHaveBeenCalledTimes(2);

    // Resolve A after B has already resolved.
    resolveA!({ default: entryA });
    await promise;

    // Registration order matches input order, not resolution order.
    expect(order).toEqual(["a", "b"]);
  });
});

// ---------------------------------------------------------------------------
// 9b. generation cache-buster (dev /@fs/ form): post-boot loads append
//     ?v=<generation>, boot loads keep the bare URL. The packaged g<N> form
//     is covered in resolvePluginEntryUrl.test.ts.
// ---------------------------------------------------------------------------

describe("rendererEntryLoader — generation cache-buster", () => {
  function captureImportedUrls(): string[] {
    const urls: string[] = [];
    const entry = makeBrandedEntry(() => undefined as undefined);
    setRendererImport((url: string) => {
      urls.push(url);
      return Promise.resolve({ default: entry });
    });
    return urls;
  }

  // DEV is forced on above and getPluginPath is mocked, so the whole URL is
  // determined — asserted exactly rather than by suffix, so a change to the
  // scheme or base cannot slip past this suite unnoticed.
  const BARE_URL = "/@fs//mock/path/@test/gen/dist/renderer.js";

  it("appends ?v=<generation> to the imported URL when a generation is passed", async () => {
    const urls = captureImportedUrls();

    await loadRendererEntries(
      [{ pluginId: "@test/gen", access: [], renderer: "dist/renderer.js" }],
      { generation: 3 }
    );

    expect(urls).toEqual([`${BARE_URL}?v=3`]);
  });

  it("imports a bare URL at boot, when no generation is passed", async () => {
    const urls = captureImportedUrls();

    await loadRendererEntries([
      { pluginId: "@test/gen", access: [], renderer: "dist/renderer.js" },
    ]);

    expect(urls).toEqual([BARE_URL]);
  });

  it("imports a bare URL when opts are passed without a generation", async () => {
    const urls = captureImportedUrls();

    await loadRendererEntries(
      [{ pluginId: "@test/gen", access: [], renderer: "dist/renderer.js" }],
      { pluginPathCount: 1 }
    );

    expect(urls).toEqual([BARE_URL]);
  });
});

// ---------------------------------------------------------------------------
// 10. provide() runtime guard — null is the only rejection
//
// The registrar rejects null/undefined with a log and publishes everything
// else unexamined, for slots and for page bodies alike. The host does the
// brand discrimination at mount time: lazySlot() unwraps __loader,
// defineJsComponent() mounts through HtmlMountAdapter, and the residual goes
// to React.
//
// Consequence: memo(), forwardRef(), lazy() — which return objects, not
// functions — are accepted. A plain object or string is also accepted and
// handed to React; React's failure is contained by PluginErrorBoundary.
// ---------------------------------------------------------------------------

describe("rendererEntryLoader — provide() runtime guard", () => {
  // The registrar's provide() is only accessible inside register(), so we
  // capture it via a plugin whose register() exercises the guard.

  function setupIpc(): { invoke: ReturnType<typeof vi.fn> } {
    const invoke = vi.fn().mockResolvedValue(undefined);
    const w = globalThis as unknown as {
      window: Record<string, unknown>;
    };
    w.window.electron = {
      ipcRenderer: {
        invoke,
        send: vi.fn(),
        on: vi.fn(),
        off: vi.fn(),
      },
    };
    return { invoke };
  }

  // Extracts PLUGIN_LOG calls from the IPC invoke mock.
  function getLogCalls(
    invoke: ReturnType<typeof vi.fn>
  ): Array<{ level: string; args: unknown[] }> {
    return (invoke.mock.calls as unknown[][])
      .filter((c) => c[0] === "plugin:log")
      .map((c) => c[1] as { level: string; args: unknown[] });
  }

  // --- null / undefined rejection ---

  it("rejects provide(tag, null) with contribution count 0 and a warning log", async () => {
    const { invoke } = setupIpc();

    const entry = definePluginRenderer(() => ({
      register(reg) {
        (
          reg as unknown as {
            provide: (tag: string, component: unknown) => void;
          }
        ).provide("toolbar.main", null);
        return undefined;
      },
    }));

    const importFn = vi.fn().mockResolvedValue({ default: entry });
    setRendererImport(importFn);

    await loadRendererEntries([
      { pluginId: "@test/null", access: [], renderer: "dist/renderer.js" },
    ]);

    expect(contributionRegistry.get("toolbar.main")).toHaveLength(0);

    const logs = getLogCalls(invoke);
    const warnLog = logs.find(
      (l) => l.level === "warn" && String(l.args[0]).includes("null/undefined")
    );
    expect(warnLog).toBeDefined();
  });

  it("rejects provide(tag, undefined) with contribution count 0 and a warning log", async () => {
    const { invoke } = setupIpc();

    const entry = definePluginRenderer(() => ({
      register(reg) {
        (
          reg as unknown as {
            provide: (tag: string, component: unknown) => void;
          }
        ).provide("toolbar.main", undefined);
        return undefined;
      },
    }));

    const importFn = vi.fn().mockResolvedValue({ default: entry });
    setRendererImport(importFn);

    await loadRendererEntries([
      { pluginId: "@test/undef", access: [], renderer: "dist/renderer.js" },
    ]);

    expect(contributionRegistry.get("toolbar.main")).toHaveLength(0);

    const logs = getLogCalls(invoke);
    const warnLog = logs.find(
      (l) => l.level === "warn" && String(l.args[0]).includes("null/undefined")
    );
    expect(warnLog).toBeDefined();
  });

  // --- branded lazy slot ---

  it("accepts a branded lazy slot via provide()", async () => {
    setupIpc();

    const branded = lazySlot(() => Promise.resolve({ default: () => null }));

    const entry = definePluginRenderer(() => ({
      register(reg) {
        (
          reg as unknown as {
            provide: (tag: string, component: unknown) => void;
          }
        ).provide("toolbar.main", branded);
        return undefined;
      },
    }));

    const importFn = vi.fn().mockResolvedValue({ default: entry });
    setRendererImport(importFn);

    await loadRendererEntries([
      {
        pluginId: "@test/lazy-branded",
        access: [],
        renderer: "dist/renderer.js",
      },
    ]);

    const contributions = contributionRegistry.get("toolbar.main");
    expect(contributions).toHaveLength(1);
    expect(contributions[0].pluginId).toBe("@test/lazy-branded");
  });

  // --- branded JsComponent: accepted for slots AND for pages ---

  it("accepts a branded JsComponent for a SLOT tag", async () => {
    setupIpc();

    const branded = defineJsComponent((_el, _props, _ctx) => ({}));

    const entry = definePluginRenderer(() => ({
      register(reg) {
        (
          reg as unknown as {
            provide: (tag: string, component: unknown) => void;
          }
        ).provide("toolbar.main", branded);
        return undefined;
      },
    }));

    const importFn = vi.fn().mockResolvedValue({ default: entry });
    setRendererImport(importFn);

    await loadRendererEntries([
      {
        pluginId: "@test/js-slot",
        access: [],
        renderer: "dist/renderer.js",
      },
    ]);

    const contributions = contributionRegistry.get("toolbar.main");
    expect(contributions).toHaveLength(1);
    expect(contributions[0].pluginId).toBe("@test/js-slot");
  });

  // Replaces "rejects a branded JsComponent for a PAGE tag with a warning".
  // Page bodies now render through the same HtmlMountAdapter tier slots use,
  // so the registrar accepts the factory arm instead of warning and dropping
  // it — and the entry it publishes must carry the branded body untouched.
  it("accepts a branded JsComponent for a PAGE tag", async () => {
    const { invoke } = setupIpc();

    const branded = defineJsComponent((_el, _props, _ctx) => ({}));

    const entry = definePluginRenderer(() => ({
      register(reg) {
        (
          reg as unknown as {
            provide: (tag: string, component: unknown, opts?: unknown) => void;
          }
        ).provide("page:my-page", branded, {
          nav: { scope: "repository-tabs", label: "Test", icon: "FileIcon" },
        });
        return undefined;
      },
    }));

    const importFn = vi.fn().mockResolvedValue({ default: entry });
    setRendererImport(importFn);

    await loadRendererEntries([
      {
        pluginId: "@test/js-page",
        access: [],
        renderer: "dist/renderer.js",
      },
    ]);

    // Page contributions use the `page:` tag prefix, not SLOT_META keys.
    const contributions = contributionRegistry.get("page:my-page");
    expect(contributions).toHaveLength(1);
    expect(contributions[0].pluginId).toBe("@test/js-page");
    expect(contributions[0].component).toBe(branded);
    expect(contributions[0].pageId).toBe("my-page");

    const logs = getLogCalls(invoke);
    const warnLog = logs.find(
      (l) =>
        l.level === "warn" && String(l.args[0]).includes("defineJsComponent()")
    );
    expect(warnLog).toBeUndefined();
  });

  // --- memo(), forwardRef(), lazy() — the headline regression ---
  // These return objects at runtime (typeof !== "function"). The old
  // typeof guard rejected them; the new residual arm accepts them.

  it("accepts a memo() component via provide() (headline regression: memo returns an object, not a function)", async () => {
    const { invoke } = setupIpc();

    const Component = () => null;
    const Memoized = memo(Component);

    const entry = definePluginRenderer(() => ({
      register(reg) {
        (
          reg as unknown as {
            provide: (tag: string, component: unknown) => void;
          }
        ).provide("toolbar.main", Memoized);
        return undefined;
      },
    }));

    const importFn = vi.fn().mockResolvedValue({ default: entry });
    setRendererImport(importFn);

    await loadRendererEntries([
      { pluginId: "@test/memo", access: [], renderer: "dist/renderer.js" },
    ]);

    const contributions = contributionRegistry.get("toolbar.main");
    expect(contributions).toHaveLength(1);
    expect(contributions[0].pluginId).toBe("@test/memo");

    // No warning — memo() is a valid component.
    const logs = getLogCalls(invoke);
    const warnLogs = logs.filter((l) => l.level === "warn");
    expect(warnLogs).toHaveLength(0);
  });

  it("accepts a forwardRef() component via provide() (forwardRef returns an object, not a function)", async () => {
    const { invoke } = setupIpc();

    const FwdRef = forwardRef((_props, _ref) => null);

    const entry = definePluginRenderer(() => ({
      register(reg) {
        (
          reg as unknown as {
            provide: (tag: string, component: unknown) => void;
          }
        ).provide("toolbar.main", FwdRef);
        return undefined;
      },
    }));

    const importFn = vi.fn().mockResolvedValue({ default: entry });
    setRendererImport(importFn);

    await loadRendererEntries([
      { pluginId: "@test/fwdref", access: [], renderer: "dist/renderer.js" },
    ]);

    const contributions = contributionRegistry.get("toolbar.main");
    expect(contributions).toHaveLength(1);
    expect(contributions[0].pluginId).toBe("@test/fwdref");

    const logs = getLogCalls(invoke);
    const warnLogs = logs.filter((l) => l.level === "warn");
    expect(warnLogs).toHaveLength(0);
  });

  it("accepts a lazy() component via provide() (lazy returns an object, not a function)", async () => {
    const { invoke } = setupIpc();

    const LazyComp = lazy(() => Promise.resolve({ default: () => null }));

    const entry = definePluginRenderer(() => ({
      register(reg) {
        (
          reg as unknown as {
            provide: (tag: string, component: unknown) => void;
          }
        ).provide("toolbar.main", LazyComp);
        return undefined;
      },
    }));

    const importFn = vi.fn().mockResolvedValue({ default: entry });
    setRendererImport(importFn);

    await loadRendererEntries([
      { pluginId: "@test/lazy", access: [], renderer: "dist/renderer.js" },
    ]);

    const contributions = contributionRegistry.get("toolbar.main");
    expect(contributions).toHaveLength(1);
    expect(contributions[0].pluginId).toBe("@test/lazy");

    const logs = getLogCalls(invoke);
    const warnLogs = logs.filter((l) => l.level === "warn");
    expect(warnLogs).toHaveLength(0);
  });

  // --- plain object: now registered (residual arm) ---
  // OLD: asserted contribution count 0 — the typeof guard rejected it.
  // NEW: the residual arm hands it to React unexamined. React's failure
  // is contained by PluginErrorBoundary. The old assertion encoded the
  // defect: it locked in the typeof check that rejected memo/forwardRef/lazy.

  it("registers a plain object via the residual arm (handed to React unexamined)", async () => {
    setupIpc();

    const entry = definePluginRenderer(() => ({
      register(reg) {
        (
          reg as unknown as {
            provide: (tag: string, component: unknown) => void;
          }
        ).provide("toolbar.main", { notAComponent: true });
        return undefined;
      },
    }));

    const importFn = vi.fn().mockResolvedValue({ default: entry });
    setRendererImport(importFn);

    await loadRendererEntries([
      { pluginId: "@test/bogus", access: [], renderer: "dist/renderer.js" },
    ]);

    // The old test asserted toHaveLength(0) — that was wrong. The typeof
    // guard that rejected plain objects also rejected memo()/forwardRef()/
    // lazy(). Removing the typeof check means plain objects reach the
    // registry; React's error boundary contains the render failure.
    const contributions = contributionRegistry.get("toolbar.main");
    expect(contributions).toHaveLength(1);
    expect(contributions[0].pluginId).toBe("@test/bogus");
  });

  // --- function component (existing, kept) ---

  it("accepts a function component via provide()", async () => {
    setupIpc();

    const Component = () => null;

    const entry = definePluginRenderer(() => ({
      register(reg) {
        (
          reg as unknown as {
            provide: (tag: string, component: unknown) => void;
          }
        ).provide("toolbar.main", Component);
        return undefined;
      },
    }));

    const importFn = vi.fn().mockResolvedValue({ default: entry });
    setRendererImport(importFn);

    await loadRendererEntries([
      { pluginId: "@test/component", access: [], renderer: "dist/renderer.js" },
    ]);

    const contributions = contributionRegistry.get("toolbar.main");
    expect(contributions).toHaveLength(1);
    expect(contributions[0].pluginId).toBe("@test/component");
  });
});

// ---------------------------------------------------------------------------
// 11. provide() page-tag validation — nav field checks and empty pageId
//
// These tests exercise the registrar's page-branch guards.
// Each test goes through the registrar (via register()) rather than
// calling contributionRegistry.provide() directly, so the validation
// code path is actually hit.
// ---------------------------------------------------------------------------

describe("rendererEntryLoader — provide() page-tag validation", () => {
  function setupIpc(): { invoke: ReturnType<typeof vi.fn> } {
    const invoke = vi.fn().mockResolvedValue(undefined);
    const w = globalThis as unknown as {
      window: Record<string, unknown>;
    };
    w.window.electron = {
      ipcRenderer: {
        invoke,
        send: vi.fn(),
        on: vi.fn(),
        off: vi.fn(),
      },
    };
    return { invoke };
  }

  function getLogCalls(
    invoke: ReturnType<typeof vi.fn>
  ): Array<{ level: string; args: unknown[] }> {
    return (invoke.mock.calls as unknown[][])
      .filter((c) => c[0] === "plugin:log")
      .map((c) => c[1] as { level: string; args: unknown[] });
  }

  // --- empty pageId (part b) ---

  it('rejects provide("page:", …) with contribution count 0 and a warning about empty page id', async () => {
    const { invoke } = setupIpc();

    const entry = definePluginRenderer(() => ({
      register(reg) {
        (
          reg as unknown as {
            provide: (tag: string, component: unknown, opts?: unknown) => void;
          }
        ).provide("page:", () => null, {
          nav: { scope: "repository-tabs", label: "Test", icon: "FileIcon" },
        });
        return undefined;
      },
    }));

    const importFn = vi.fn().mockResolvedValue({ default: entry });
    setRendererImport(importFn);

    await loadRendererEntries([
      { pluginId: "@test/empty-id", access: [], renderer: "dist/renderer.js" },
    ]);

    expect(contributionRegistry.get("page:")).toHaveLength(0);

    const logs = getLogCalls(invoke);
    const warnLog = logs.find(
      (l) => l.level === "warn" && String(l.args[0]).includes("empty page id")
    );
    expect(warnLog).toBeDefined();
  });

  //   --- whitespace-only pageId ---

  it('rejects provide("page:   ", …) — a whitespace-only page id is empty', async () => {
    const { invoke } = setupIpc();

    const entry = definePluginRenderer(() => ({
      register(reg) {
        (
          reg as unknown as {
            provide: (tag: string, component: unknown, opts?: unknown) => void;
          }
        ).provide("page:   ", () => null, {
          nav: { scope: "repository-tabs", label: "Test", icon: "FileIcon" },
        });
        return undefined;
      },
    }));

    const importFn = vi.fn().mockResolvedValue({ default: entry });
    setRendererImport(importFn);

    await loadRendererEntries([
      { pluginId: "@test/ws-id", access: [], renderer: "dist/renderer.js" },
    ]);

    // Bare `!pageId` would have accepted this and registered the page under
    // an invisible id that no route or selector can ever name.
    expect(contributionRegistry.get("page:   ")).toHaveLength(0);

    const logs = getLogCalls(invoke);
    const warnLog = logs.find(
      (l) => l.level === "warn" && String(l.args[0]).includes("empty page id")
    );
    expect(warnLog).toBeDefined();
  });

  //   --- nav.contributesTo validation (the sibling guard) ---

  it("rejects a typo'd nav.contributesTo with contribution count 0 and a warning listing valid values", async () => {
    const { invoke } = setupIpc();

    const entry = definePluginRenderer(() => ({
      register(reg) {
        (
          reg as unknown as {
            provide: (tag: string, component: unknown, opts?: unknown) => void;
          }
        ).provide("page:bad-target", () => null, {
          nav: {
            scope: "repository-tabs",
            label: "Test",
            icon: "FileIcon",
            contributesTo: "branchez",
          },
        });
        return undefined;
      },
    }));

    const importFn = vi.fn().mockResolvedValue({ default: entry });
    setRendererImport(importFn);

    await loadRendererEntries([
      {
        pluginId: "@test/bad-target",
        access: [],
        renderer: "dist/renderer.js",
      },
    ]);

    expect(contributionRegistry.get("page:bad-target")).toHaveLength(0);

    const logs = getLogCalls(invoke);
    const warnLog = logs.find(
      (l) =>
        l.level === "warn" &&
        String(l.args[0]).includes("invalid nav.contributesTo")
    );
    expect(warnLog).toBeDefined();
    expect(String(warnLog!.args[0])).toContain("branches");
  });

  it("accepts a valid nav.contributesTo — the guard must not over-reject", async () => {
    setupIpc();

    const entry = definePluginRenderer(() => ({
      register(reg) {
        (
          reg as unknown as {
            provide: (tag: string, component: unknown, opts?: unknown) => void;
          }
        ).provide("page:good-target", () => null, {
          nav: {
            scope: "repository-tabs",
            label: "Test",
            icon: "FileIcon",
            contributesTo: "branches",
          },
        });
        return undefined;
      },
    }));

    const importFn = vi.fn().mockResolvedValue({ default: entry });
    setRendererImport(importFn);

    await loadRendererEntries([
      {
        pluginId: "@test/good-target",
        access: [],
        renderer: "dist/renderer.js",
      },
    ]);

    expect(contributionRegistry.get("page:good-target")).toHaveLength(1);
  });

  it("accepts an omitted nav.contributesTo — the field is optional", async () => {
    setupIpc();

    const entry = definePluginRenderer(() => ({
      register(reg) {
        (
          reg as unknown as {
            provide: (tag: string, component: unknown, opts?: unknown) => void;
          }
        ).provide("page:no-target", () => null, {
          nav: { scope: "repository-tabs", label: "Test", icon: "FileIcon" },
        });
        return undefined;
      },
    }));

    const importFn = vi.fn().mockResolvedValue({ default: entry });
    setRendererImport(importFn);

    await loadRendererEntries([
      {
        pluginId: "@test/no-target",
        access: [],
        renderer: "dist/renderer.js",
      },
    ]);

    expect(contributionRegistry.get("page:no-target")).toHaveLength(1);
  });

  // --- nav: {} (all required fields missing — scope check fires first) ---

  it("rejects nav: {} with contribution count 0 and a warning about invalid scope", async () => {
    const { invoke } = setupIpc();

    const entry = definePluginRenderer(() => ({
      register(reg) {
        (
          reg as unknown as {
            provide: (tag: string, component: unknown, opts?: unknown) => void;
          }
        ).provide("page:empty-nav", () => null, { nav: {} });
        return undefined;
      },
    }));

    const importFn = vi.fn().mockResolvedValue({ default: entry });
    setRendererImport(importFn);

    await loadRendererEntries([
      {
        pluginId: "@test/empty-nav",
        access: [],
        renderer: "dist/renderer.js",
      },
    ]);

    expect(contributionRegistry.get("page:empty-nav")).toHaveLength(0);

    const logs = getLogCalls(invoke);
    const warnLog = logs.find(
      (l) =>
        l.level === "warn" && String(l.args[0]).includes("invalid nav.scope")
    );
    expect(warnLog).toBeDefined();
  });

  // --- typo'd scope ---

  it("rejects a typo'd nav.scope with contribution count 0 and a warning listing valid values", async () => {
    const { invoke } = setupIpc();

    const entry = definePluginRenderer(() => ({
      register(reg) {
        (
          reg as unknown as {
            provide: (tag: string, component: unknown, opts?: unknown) => void;
          }
        ).provide("page:bad-scope", () => null, {
          nav: {
            scope: "repo-tabs",
            label: "Test",
            icon: "FileIcon",
          },
        });
        return undefined;
      },
    }));

    const importFn = vi.fn().mockResolvedValue({ default: entry });
    setRendererImport(importFn);

    await loadRendererEntries([
      {
        pluginId: "@test/bad-scope",
        access: [],
        renderer: "dist/renderer.js",
      },
    ]);

    expect(contributionRegistry.get("page:bad-scope")).toHaveLength(0);

    const logs = getLogCalls(invoke);
    const warnLog = logs.find(
      (l) =>
        l.level === "warn" && String(l.args[0]).includes("invalid nav.scope")
    );
    expect(warnLog).toBeDefined();
    // The warning should include the valid values.
    expect(String(warnLog!.args[0])).toContain("repository-tabs");
  });

  // --- missing label ---

  it("rejects nav with missing label with contribution count 0 and a warning", async () => {
    const { invoke } = setupIpc();

    const entry = definePluginRenderer(() => ({
      register(reg) {
        (
          reg as unknown as {
            provide: (tag: string, component: unknown, opts?: unknown) => void;
          }
        ).provide("page:no-label", () => null, {
          nav: {
            scope: "repository-tabs",
            icon: "FileIcon",
          },
        });
        return undefined;
      },
    }));

    const importFn = vi.fn().mockResolvedValue({ default: entry });
    setRendererImport(importFn);

    await loadRendererEntries([
      {
        pluginId: "@test/no-label",
        access: [],
        renderer: "dist/renderer.js",
      },
    ]);

    expect(contributionRegistry.get("page:no-label")).toHaveLength(0);

    const logs = getLogCalls(invoke);
    const warnLog = logs.find(
      (l) =>
        l.level === "warn" && String(l.args[0]).includes("non-empty nav.label")
    );
    expect(warnLog).toBeDefined();
  });

  // --- missing icon ---

  it("rejects nav with missing icon with contribution count 0 and a warning", async () => {
    const { invoke } = setupIpc();

    const entry = definePluginRenderer(() => ({
      register(reg) {
        (
          reg as unknown as {
            provide: (tag: string, component: unknown, opts?: unknown) => void;
          }
        ).provide("page:no-icon", () => null, {
          nav: {
            scope: "repository-tabs",
            label: "Test",
          },
        });
        return undefined;
      },
    }));

    const importFn = vi.fn().mockResolvedValue({ default: entry });
    setRendererImport(importFn);

    await loadRendererEntries([
      {
        pluginId: "@test/no-icon",
        access: [],
        renderer: "dist/renderer.js",
      },
    ]);

    expect(contributionRegistry.get("page:no-icon")).toHaveLength(0);

    const logs = getLogCalls(invoke);
    const warnLog = logs.find(
      (l) =>
        l.level === "warn" && String(l.args[0]).includes("non-empty nav.icon")
    );
    expect(warnLog).toBeDefined();
  });

  // --- valid page registration (positive case) ---

  it("accepts a valid page registration with all required nav fields", async () => {
    const { invoke } = setupIpc();

    const entry = definePluginRenderer(() => ({
      register(reg) {
        (
          reg as unknown as {
            provide: (tag: string, component: unknown, opts?: unknown) => void;
          }
        ).provide("page:valid-page", () => null, {
          nav: {
            scope: "repository-tabs",
            label: "My Page",
            icon: "FileIcon",
          },
        });
        return undefined;
      },
    }));

    const importFn = vi.fn().mockResolvedValue({ default: entry });
    setRendererImport(importFn);

    await loadRendererEntries([
      {
        pluginId: "@test/valid-page",
        access: [],
        renderer: "dist/renderer.js",
      },
    ]);

    const contributions = contributionRegistry.get("page:valid-page");
    expect(contributions).toHaveLength(1);
    expect(contributions[0].pluginId).toBe("@test/valid-page");
    expect(contributions[0].nav?.scope).toBe("repository-tabs");
    expect(contributions[0].nav?.label).toBe("My Page");
    expect(contributions[0].nav?.icon).toBe("FileIcon");

    const logs = getLogCalls(invoke);
    const warnLogs = logs.filter((l) => l.level === "warn");
    expect(warnLogs).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// 11. staged registration (the reload path)
//
// opts.staged runs register() against a buffer and commits the whole set in
// one tick: the plugin's previous contributions are dropped and the new ones
// land with nothing in between. A rebuild that fails partway therefore cannot
// take a working UI down with it. Validation is unchanged — it still happens
// inside provide(), while register() runs.
// ---------------------------------------------------------------------------

describe("rendererEntryLoader — staged registration", () => {
  const STAGED = "@test/staged";
  const TAG = "toolbar.main";

  type LooseProvide = {
    provide: (
      tag: string,
      component: unknown,
      opts?: unknown
    ) => { dispose(): void };
  };

  function setupIpc(): { invoke: ReturnType<typeof vi.fn> } {
    const invoke = vi.fn().mockResolvedValue(undefined);
    const w = globalThis as unknown as { window: Record<string, unknown> };
    w.window.electron = {
      ipcRenderer: { invoke, send: vi.fn(), on: vi.fn(), off: vi.fn() },
    };
    return { invoke };
  }

  function warnCount(invoke: ReturnType<typeof vi.fn>): number {
    return (invoke.mock.calls as unknown[][]).filter(
      (c) =>
        c[0] === "plugin:log" && (c[1] as { level: string }).level === "warn"
    ).length;
  }

  function loadStaged(entry: unknown): Promise<void> {
    setRendererImport(vi.fn().mockResolvedValue({ default: entry }));
    return loadRendererEntries(
      [{ pluginId: STAGED, access: [], renderer: "dist/renderer.js" }],
      { staged: true }
    );
  }

  function components(): unknown[] {
    return contributionRegistry.get(TAG).map((e) => e.component);
  }

  it("rejects an unknown tag while register() runs, and still commits its valid sibling", async () => {
    const { invoke } = setupIpc();
    const Good: () => null = () => null;
    let warnsDuringRegister = -1;

    const entry = definePluginRenderer(() => ({
      register(reg) {
        const loose = reg as unknown as LooseProvide;
        loose.provide("nonsense.tag", () => null);
        // Already warned, with the commit still to come: the buffer defers
        // the registry writes, never the validation.
        warnsDuringRegister = warnCount(invoke);
        loose.provide(TAG, Good, { mode: "append" });
        return undefined;
      },
    }));

    await loadStaged(entry);

    expect(warnsDuringRegister).toBe(1);
    expect(contributionRegistry.get("nonsense.tag")).toHaveLength(0);
    expect(components()).toEqual([Good]);
  });

  it("commits the buffered provides in call order", async () => {
    setupIpc();
    const First: () => null = () => null;
    const Second: () => null = () => null;

    const entry = definePluginRenderer(() => ({
      register(reg) {
        const loose = reg as unknown as LooseProvide;
        loose.provide(TAG, First, { mode: "append" });
        loose.provide(TAG, Second, { mode: "append" });
        return undefined;
      },
    }));

    await loadStaged(entry);

    expect(components()).toEqual([First, Second]);
  });

  it("leaves the registry untouched when register() throws after a provide()", async () => {
    setupIpc();
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    const entry = definePluginRenderer(() => ({
      register(reg) {
        (reg as unknown as LooseProvide).provide(TAG, () => null, {
          mode: "append",
        });
        throw new Error("register blew up");
      },
    }));

    await loadStaged(entry);

    expect(contributionRegistry.get(TAG)).toHaveLength(0);

    warnSpy.mockRestore();
  });

  it("drops a staged contribution disposed before the commit and honours the Disposable after it", async () => {
    setupIpc();
    const Kept: () => null = () => null;
    const Transient: () => null = () => null;
    // Placeholder rather than null: a union would narrow to null here and
    // make the call below a type error. The [Kept] assertion proves register()
    // replaced it.
    let keptHandle: { dispose(): void } = { dispose: vi.fn() };

    const entry = definePluginRenderer(() => ({
      register(reg) {
        const loose = reg as unknown as LooseProvide;
        keptHandle = loose.provide(TAG, Kept, { mode: "append" });
        loose.provide(TAG, Transient, { mode: "append" }).dispose();
        return undefined;
      },
    }));

    await loadStaged(entry);

    expect(components()).toEqual([Kept]);

    // After the commit the proxy owns the real registry entry.
    keptHandle.dispose();
    expect(contributionRegistry.get(TAG)).toHaveLength(0);
  });

  it("replaces the plugin's previous contributions at the commit", async () => {
    setupIpc();
    const V1: () => null = () => null;
    const V2: () => null = () => null;
    const makeEntryFor = (component: () => null) =>
      definePluginRenderer(() => ({
        register(reg) {
          (reg as unknown as LooseProvide).provide(TAG, component, {
            mode: "append",
          });
          return undefined;
        },
      }));

    setRendererImport(vi.fn().mockResolvedValue({ default: makeEntryFor(V1) }));
    await loadRendererEntries([
      { pluginId: STAGED, access: [], renderer: "dist/renderer.js" },
    ]);
    expect(components()).toEqual([V1]);

    await loadStaged(makeEntryFor(V2));

    expect(components()).toEqual([V2]);
  });
});
