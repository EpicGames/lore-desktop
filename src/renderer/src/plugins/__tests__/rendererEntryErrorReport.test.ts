// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Renderer half of ref 24333: a renderer entry that fails to import, fails the
// brand check, or throws in register() is reported to main on
// PLUGIN_RENDERER_ERROR with the plugin id, the stage and the bare message, so
// main can store it on the plugin record and the Plugins screen can show it.

import { definePluginRenderer } from "@lore-vcs/desktop-plugins-sdk/renderer";
import { configureStore } from "@reduxjs/toolkit";
import { ipcEvent } from "@shared/ipcEvents";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { __resetContributionRegistryForTests } from "../contributionRegistry";
import { __resetPluginBridgeRegistryForTests } from "../pluginBridgeRegistry";
import { __resetPluginPortRegistryForTests } from "../pluginPortRegistry";
import { __resetRendererEntryRegistryForTests } from "../rendererEntryRegistry";
import { RendererPluginRuntime } from "../RendererPluginRuntime";
import { importRendererEntry, setRendererImport } from "./rendererImportSeam";

import type { RendererIpcBridge } from "../RendererPluginRuntime";
import type { PluginRendererErrorPayload } from "@shared/plugins/pluginManagementIpc";

vi.mock("../pluginPathRegistry", () => ({
  getPluginPath: (id: string) => `/mock/path/${id}`,
  setPluginPaths: vi.fn(),
  setPluginPath: vi.fn(),
  removePluginPath: vi.fn(),
}));

const PLUGIN = "@test/broken";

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
    on: vi.fn().mockReturnValue(() => {}),
    off: vi.fn(),
  };
}

async function bootWith(importResult: Promise<unknown>) {
  const ipc = makeIpc();
  const w = globalThis as unknown as { window: Record<string, unknown> };
  w.window.electron = { ipcRenderer: ipc };
  setRendererImport(vi.fn(() => importResult));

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
  return { runtime, ipc };
}

function errorReports(ipc: RendererIpcBridge): PluginRendererErrorPayload[] {
  return (ipc.send as ReturnType<typeof vi.fn>).mock.calls
    .filter((call) => call[0] === ipcEvent.PLUGIN_RENDERER_ERROR)
    .map((call) => call[1] as PluginRendererErrorPayload);
}

let originalDev: boolean;
let warnSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  originalDev = import.meta.env.DEV;
  (import.meta.env as unknown as { DEV: boolean }).DEV = true;
  warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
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

describe("renderer entry error reporting", () => {
  it("reports a failed import with the bare message", async () => {
    const error = new Error("Failed to fetch dynamically imported module");
    error.stack = "secret stack";
    const { runtime, ipc } = await bootWith(Promise.reject(error));

    expect(errorReports(ipc)).toEqual([
      {
        pluginId: PLUGIN,
        stage: "import",
        message: "Failed to fetch dynamically imported module",
      },
    ]);
    expect(warnSpy).toHaveBeenCalled();

    await runtime.shutdown();
  });

  it("reports a default export that fails the brand check", async () => {
    const { runtime, ipc } = await bootWith(
      Promise.resolve({ default: { register: vi.fn() } })
    );

    const reports = errorReports(ipc);
    expect(reports).toHaveLength(1);
    expect(reports[0]).toMatchObject({
      pluginId: PLUGIN,
      stage: "brand-check",
    });
    expect(reports[0].message).toBeTruthy();

    await runtime.shutdown();
  });

  it("reports a register() that throws", async () => {
    const entry = definePluginRenderer(() => ({
      register: () => {
        throw new Error("register exploded");
      },
    }));
    const { runtime, ipc } = await bootWith(
      Promise.resolve({ default: entry })
    );

    expect(errorReports(ipc)).toEqual([
      { pluginId: PLUGIN, stage: "register", message: "register exploded" },
    ]);

    await runtime.shutdown();
  });

  it("reports nothing for a plugin that loads cleanly", async () => {
    const entry = definePluginRenderer(() => ({ register: () => undefined }));
    const { runtime, ipc } = await bootWith(
      Promise.resolve({ default: entry })
    );

    expect(errorReports(ipc)).toEqual([]);

    await runtime.shutdown();
  });
});
