// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "fs";
import os from "os";
import path from "path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { MainPluginRuntimeDeps } from "../MainPluginRuntime";
import type { PluginRegistryRecord } from "../pluginRegistryRepo";
import type { PluginSource } from "@lore-vcs/desktop-plugins-sdk";

vi.mock("electron-log", () => {
  const fns = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  };
  return { default: fns, ...fns };
});

const openPath = vi.fn<(target: string) => Promise<string>>();

vi.mock("electron", () => ({
  MessageChannelMain: class {
    port1 = { on: vi.fn(), off: vi.fn(), close: vi.fn() };
    port2 = { close: vi.fn() };
  },
  app: {
    getVersion: () => "1.0.0",
    getPath: () => "/tmp",
    isPackaged: false,
  },
  shell: { openPath: (target: string) => openPath(target) },
}));

vi.mock("../pluginDiscovery", () => ({
  discoverPlugins: () => [],
  userRoot: () => "/nonexistent/plugins-root",
}));

// Null-prototype: keys are plugin ids, which are user-controlled strings.
let rows: Record<string, PluginRegistryRecord>;

vi.mock("../pluginRegistryRepo", () => ({
  upsertPlugin: vi.fn(),
  markErrored: vi.fn(),
  markMissing: vi.fn(),
  getAll: () => Object.values(rows),
  getById: (id: string) => rows[id] ?? null,
  setUserDisabled: vi.fn(),
  deletePlugin: vi.fn(),
}));

const { MainPluginRuntime } = await import("../MainPluginRuntime");

let workDir: string;

function makeRuntime() {
  const deps = {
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
  } as unknown as MainPluginRuntimeDeps;
  return new MainPluginRuntime(deps);
}

function row(id: string, source: PluginSource, dir: string): void {
  rows[id] = {
    id,
    source,
    path: dir,
    version: "1.0.0",
    enginesLore: ">=1.0.0",
    trust: null,
    enabled: true,
    userDisabled: false,
    installedAt: 0,
    updatedAt: 0,
    manifest: { id } as PluginRegistryRecord["manifest"],
    error: null,
  };
}

beforeEach(() => {
  workDir = mkdtempSync(path.join(os.tmpdir(), "lore-desktop-reveal-test-"));
  rows = Object.create(null);
  openPath.mockReset();
  openPath.mockResolvedValue("");
});

afterEach(() => {
  rmSync(workDir, { recursive: true, force: true });
});

describe("MainPluginRuntime.revealPluginFolder", () => {
  it.each<PluginSource>(["user", "bundled", "dev"])(
    "opens the registry row's path for a %s plugin",
    async (source) => {
      const dir = path.join(workDir, source, "@acme", "demo");
      mkdirSync(dir, { recursive: true });
      row("@acme/demo", source, dir);

      await expect(
        makeRuntime().revealPluginFolder("@acme/demo")
      ).resolves.toBeUndefined();

      expect(openPath).toHaveBeenCalledExactlyOnceWith(dir);
    }
  );

  it("rejects an unknown id without opening anything", async () => {
    await expect(
      makeRuntime().revealPluginFolder("@acme/missing")
    ).rejects.toThrow("Plugin folder not found");

    expect(openPath).not.toHaveBeenCalled();
  });

  it("rejects when the row's folder is gone from disk", async () => {
    row("@acme/demo", "user", path.join(workDir, "gone"));

    await expect(
      makeRuntime().revealPluginFolder("@acme/demo")
    ).rejects.toThrow("Plugin folder not found");

    expect(openPath).not.toHaveBeenCalled();
  });

  // openPath on a file launches it; a row path that is no longer a directory
  // must be refused rather than opened.
  it("rejects when the row's path is a file", async () => {
    const file = path.join(workDir, "demo");
    writeFileSync(file, "not a folder");
    row("@acme/demo", "user", file);

    await expect(
      makeRuntime().revealPluginFolder("@acme/demo")
    ).rejects.toThrow("Plugin folder not found");

    expect(openPath).not.toHaveBeenCalled();
  });

  it("follows a symlinked plugin folder", async () => {
    const real = path.join(workDir, "real-demo");
    mkdirSync(real);
    const link = path.join(workDir, "linked-demo");
    symlinkSync(real, link);
    row("@acme/demo", "dev", link);

    await expect(
      makeRuntime().revealPluginFolder("@acme/demo")
    ).resolves.toBeUndefined();

    expect(openPath).toHaveBeenCalledExactlyOnceWith(link);
  });

  // shell.openPath reports failure as a resolved non-empty string, not a
  // rejection; it must surface as an error to the caller.
  it("rejects with the shell's message when opening fails", async () => {
    const dir = path.join(workDir, "@acme", "demo");
    mkdirSync(dir, { recursive: true });
    row("@acme/demo", "user", dir);
    openPath.mockResolvedValue("boom");

    await expect(
      makeRuntime().revealPluginFolder("@acme/demo")
    ).rejects.toThrow("boom");

    expect(openPath).toHaveBeenCalledExactlyOnceWith(dir);
  });
});
