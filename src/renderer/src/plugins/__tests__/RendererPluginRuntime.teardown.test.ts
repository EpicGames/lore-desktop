// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Pins the synchronicity contract of the PLUGIN_DEACTIVATED middleware branch.
// teardownPlugin() returns a promise so a post-boot reload can await the old
// deactivate() before importing the replacement bundle, but the middleware
// itself must stay synchronous: every observable teardown step has to land
// before dispatch() returns, or a render scheduled between dispatch and the
// next microtask would still see the deactivated plugin's contributions.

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

const PLUGIN = "@test/teardown";

function makeIpc(): RendererIpcBridge {
  return {
    invoke: vi.fn().mockResolvedValue({
      activePlugins: [],
      pluginPaths: { [PLUGIN]: "/abs/path" },
      installedPlugins: [
        { pluginId: PLUGIN, access: [], renderer: "dist/renderer.js" },
      ],
    }),
    send: vi.fn(),
    // rendererBridge stores ipc.on()'s return value as its unsubscribe hook.
    on: vi.fn().mockReturnValue(() => {}),
    off: vi.fn(),
  };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

let originalDev: boolean;

beforeEach(() => {
  originalDev = import.meta.env.DEV;
  (import.meta.env as unknown as { DEV: boolean }).DEV = true;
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

describe("PLUGIN_DEACTIVATED middleware branch", () => {
  it("disposes contributions and enters deactivate() before dispatch() returns", async () => {
    const order: string[] = [];
    let resolveDeactivate: () => void;
    const blockDeactivate = new Promise<void>((r) => {
      resolveDeactivate = r;
    });

    const entry = definePluginRenderer(() => ({
      register: (ctx: RendererRegistrar<never>) => {
        ctx.provide("toolbar.right", () => null, { mode: "append" });
      },
      activate: vi.fn(),
      deactivate: () => {
        order.push("deactivate-start");
        return blockDeactivate.then(() => {
          order.push("deactivate-end");
        });
      },
    }));

    setRendererImport(vi.fn().mockResolvedValue({ default: entry }));

    const ipc = makeIpc();
    const w = globalThis as unknown as { window: Record<string, unknown> };
    w.window.electron = { ipcRenderer: ipc };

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
    expect(contributionRegistry.get("toolbar.right")).toHaveLength(1);

    store.dispatch({
      type: "plugins/deactivated",
      payload: { pluginId: PLUGIN },
    });

    // No await between dispatch and these assertions: the contributions are
    // already gone, the entry is no longer activated, and deactivate() has
    // been entered — all on the dispatch call stack.
    expect(contributionRegistry.get("toolbar.right")).toEqual([]);
    expect(isActivated(PLUGIN)).toBe(false);
    expect(order).toEqual(["deactivate-start"]);

    // The promise teardownPlugin returns is what a post-boot reload awaits.
    resolveDeactivate!();
    await flush();
    expect(order).toEqual(["deactivate-start", "deactivate-end"]);

    await runtime.shutdown();
  });
});
