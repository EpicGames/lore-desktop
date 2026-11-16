// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Pins the renderer half of the disable/uninstall/replace lifecycle: main
// broadcasts PLUGIN_DEACTIVATED for the plugin id whether or not it was ever
// activated, and the renderer must drop every register()-time contribution
// (pages, tab views, slots) on that event — a dormant plugin's Branches view
// selector or toolbar slot must not survive as a dead entry.

import { definePluginRenderer } from "@lore-vcs/desktop-plugins-sdk/renderer";
import { configureStore } from "@reduxjs/toolkit";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  contributionRegistry,
  __resetContributionRegistryForTests,
} from "../contributionRegistry";
import { __resetPluginBridgeRegistryForTests } from "../pluginBridgeRegistry";
import { __resetPluginPortRegistryForTests } from "../pluginPortRegistry";
import {
  getEntry,
  isActivated,
  __resetRendererEntryRegistryForTests,
} from "../rendererEntryRegistry";
import { RendererPluginRuntime } from "../RendererPluginRuntime";
import { importRendererEntry, setRendererImport } from "./rendererImportSeam";

import type { RendererIpcBridge } from "../RendererPluginRuntime";
import type { RendererRegistrar } from "@lore-vcs/desktop-plugins-sdk/renderer";

vi.mock("../pluginPathRegistry", () => ({
  getPluginPath: (id: string) => `/mock/path/${id}`,
  setPluginPaths: vi.fn(),
  setPluginPath: vi.fn(),
  removePluginPath: vi.fn(),
}));

const PLUGIN = "@test/dormant-explorer";
const OTHER = "@test/other";

function makeIpc(): RendererIpcBridge {
  return {
    invoke: vi.fn().mockResolvedValue({
      activePlugins: [],
      pluginPaths: { [PLUGIN]: "/abs/path", [OTHER]: "/abs/other" },
      installedPlugins: [
        { pluginId: PLUGIN, access: [], renderer: "dist/renderer.js" },
        { pluginId: OTHER, access: [], renderer: "dist/renderer.js" },
      ],
    }),
    send: vi.fn(),
    on: vi.fn().mockReturnValue(() => {}),
    off: vi.fn(),
  };
}

// Page tags are keyed by page id, so each fixture plugin needs its own.
const registerContributions =
  (pageId: string) => (ctx: RendererRegistrar<never>) => {
    ctx.provide(`page:${pageId}`, () => null, {
      nav: {
        scope: "repository-tabs",
        label: "Explorer view",
        icon: "BranchIcon",
        priority: 35,
        contributesTo: "branches",
      },
    });
    ctx.provide("toolbar.right", () => null, { mode: "append" });
  };

const deactivateSpy = vi.fn();

function makeEntry(pageId: string) {
  return definePluginRenderer(() => ({
    register: registerContributions(pageId),
    activate: vi.fn(),
    deactivate: deactivateSpy,
  }));
}

function pluginIdsIn(entries: readonly { pluginId: string }[]) {
  return entries.map((e) => e.pluginId);
}

async function bootRuntime() {
  const ipc = makeIpc();
  const w = globalThis as unknown as { window: Record<string, unknown> };
  w.window.electron = { ipcRenderer: ipc };
  setRendererImport(
    vi.fn((url: string) =>
      Promise.resolve({
        default: makeEntry(url.includes("other") ? "other-main" : "main"),
      })
    )
  );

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
  return { runtime, store };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

let originalDev: boolean;

beforeEach(() => {
  originalDev = import.meta.env.DEV;
  (import.meta.env as unknown as { DEV: boolean }).DEV = true;
  deactivateSpy.mockClear();
});

afterEach(() => {
  (import.meta.env as unknown as { DEV: boolean }).DEV = originalDev;
  setRendererImport(null);
  __resetRendererEntryRegistryForTests();
  __resetPluginBridgeRegistryForTests();
  __resetPluginPortRegistryForTests();
  __resetContributionRegistryForTests();
  vi.restoreAllMocks();
});

describe("PLUGIN_DEACTIVATED for a dormant plugin", () => {
  it("drops register()-time pages and slots without ever activating", async () => {
    const { runtime, store } = await bootRuntime();

    expect(isActivated(PLUGIN)).toBe(false);
    expect(
      pluginIdsIn(contributionRegistry.getPages("repository-tabs"))
    ).toEqual(expect.arrayContaining([PLUGIN, OTHER]));
    expect(contributionRegistry.getPage(PLUGIN, "main")).toBeDefined();
    expect(pluginIdsIn(contributionRegistry.get("toolbar.right"))).toEqual(
      expect.arrayContaining([PLUGIN, OTHER])
    );

    store.dispatch({
      type: "plugins/deactivated",
      payload: { pluginId: PLUGIN },
    });

    await vi.waitFor(() =>
      expect(
        pluginIdsIn(contributionRegistry.getPages("repository-tabs"))
      ).toEqual([OTHER])
    );
    expect(contributionRegistry.getPage(PLUGIN, "main")).toBeUndefined();
    expect(pluginIdsIn(contributionRegistry.get("toolbar.right"))).toEqual([
      OTHER,
    ]);
    expect(isActivated(PLUGIN)).toBe(false);
    expect(deactivateSpy).not.toHaveBeenCalled();

    await runtime.shutdown();
  });

  it("is a no-op when the event repeats", async () => {
    const { runtime, store } = await bootRuntime();

    store.dispatch({
      type: "plugins/deactivated",
      payload: { pluginId: PLUGIN },
    });
    await vi.waitFor(() =>
      expect(pluginIdsIn(contributionRegistry.get("toolbar.right"))).toEqual([
        OTHER,
      ])
    );
    expect(() =>
      store.dispatch({
        type: "plugins/deactivated",
        payload: { pluginId: PLUGIN },
      })
    ).not.toThrow();
    await flush();

    expect(pluginIdsIn(contributionRegistry.get("toolbar.right"))).toEqual([
      OTHER,
    ]);
    expect(deactivateSpy).not.toHaveBeenCalled();

    await runtime.shutdown();
  });

  it("reaches the same end state for an activated plugin, plus its deactivate()", async () => {
    const { runtime, store } = await bootRuntime();

    store.dispatch({
      type: "plugins/activated",
      payload: {
        pluginId: PLUGIN,
        access: [],
        version: "0.1.0",
        source: "dev" as const,
        trust: "unsigned" as const,
        epoch: 1,
      },
    });
    await vi.waitFor(() => expect(isActivated(PLUGIN)).toBe(true));

    store.dispatch({
      type: "plugins/deactivated",
      payload: { pluginId: PLUGIN },
    });

    await vi.waitFor(() =>
      expect(contributionRegistry.getPage(PLUGIN, "main")).toBeUndefined()
    );
    expect(pluginIdsIn(contributionRegistry.get("toolbar.right"))).toEqual([
      OTHER,
    ]);
    expect(isActivated(PLUGIN)).toBe(false);
    await vi.waitFor(() => expect(deactivateSpy).toHaveBeenCalledTimes(1));

    await runtime.shutdown();
  });
});

// The one deactivation that does not drop the contributions: main broadcasts
// it from inside reload(), where a replacement bundle is already on its way
// and the reload's own commit swaps the UI in one tick.
//
// It does drop the entry. The bundle behind it is dead the moment its
// deactivate() has been invoked, and the replacement's PLUGIN_ACTIVATED — which
// main sends before the entry push — must park as a pending activation rather
// than re-run the dead bundle. The unload push retire emits used to drop the
// entry; it no longer touches this plugin at all.
describe('PLUGIN_DEACTIVATED with reason "reload"', () => {
  it("keeps a dormant plugin's pages and slots mounted, and drops its entry", async () => {
    const { runtime, store } = await bootRuntime();
    expect(getEntry(PLUGIN)).not.toBeNull();

    store.dispatch({
      type: "plugins/deactivated",
      payload: { pluginId: PLUGIN, reason: "reload" },
    });
    await flush();

    expect(
      pluginIdsIn(contributionRegistry.getPages("repository-tabs"))
    ).toEqual(expect.arrayContaining([PLUGIN, OTHER]));
    expect(contributionRegistry.getPage(PLUGIN, "main")).toBeDefined();
    expect(pluginIdsIn(contributionRegistry.get("toolbar.right"))).toEqual(
      expect.arrayContaining([PLUGIN, OTHER])
    );
    expect(isActivated(PLUGIN)).toBe(false);
    expect(getEntry(PLUGIN)).toBeNull();
    // Only this plugin's: a reload is per-id.
    expect(getEntry(OTHER)).not.toBeNull();
    expect(deactivateSpy).not.toHaveBeenCalled();

    await runtime.shutdown();
  });

  it("keeps an activated plugin's contributions mounted, drops its entry, and still runs its deactivate()", async () => {
    const { runtime, store } = await bootRuntime();

    store.dispatch({
      type: "plugins/activated",
      payload: {
        pluginId: PLUGIN,
        access: [],
        version: "0.1.0",
        source: "dev" as const,
        trust: "unsigned" as const,
        epoch: 1,
      },
    });
    await vi.waitFor(() => expect(isActivated(PLUGIN)).toBe(true));

    store.dispatch({
      type: "plugins/deactivated",
      payload: { pluginId: PLUGIN, reason: "reload" },
    });

    await vi.waitFor(() => expect(deactivateSpy).toHaveBeenCalledTimes(1));
    expect(contributionRegistry.getPage(PLUGIN, "main")).toBeDefined();
    expect(pluginIdsIn(contributionRegistry.get("toolbar.right"))).toEqual(
      expect.arrayContaining([PLUGIN, OTHER])
    );
    expect(isActivated(PLUGIN)).toBe(false);
    // The hook still ran against the entry the teardown captured, even though
    // the registry no longer holds it.
    expect(getEntry(PLUGIN)).toBeNull();
    expect(getEntry(OTHER)).not.toBeNull();

    await runtime.shutdown();
  });
});
