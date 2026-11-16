// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "fs";
import os from "os";
import path from "path";

import { resolveUserPluginsRoot } from "@shared/plugins/pluginsRoot";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PluginManifest } from "@lore-vcs/desktop-plugins-sdk";
import type {
  PluginMgmtInstallProgressPayload,
  PluginMgmtLinkDevResult,
} from "@shared/plugins/pluginManagementIpc";
import type * as FsModuleNs from "fs";

type FsModule = typeof FsModuleNs;

const HOST_VERSION = "1.3.0";

let workDir: string;
let appHomeDir: string;
let injectedHome: string;
let appDir: string;
let resourcesDir: string;
let pluginsRoot: string;

// lstatSync is wrapped (not replaced) so a test can prove the shape check
// refuses a malformed path before any filesystem call happens.
vi.mock("fs", async (importOriginal) => {
  const actual = await importOriginal<FsModule>();
  return { ...actual, lstatSync: vi.fn(actual.lstatSync) };
});

// Electron stubs must be in place before importing modules that touch `app`.
vi.mock("electron", () => ({
  app: {
    getVersion: () => HOST_VERSION,
    getAppPath: () => appDir,
    isPackaged: false,
    getPath: (name: string) => path.join(workDir, name),
  },
  // Every test injects showOpenDialog; this only keeps the import resolvable.
  dialog: {},
  BrowserWindow: { fromWebContents: vi.fn() },
}));

vi.mock("electron-log", () => {
  const fns = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  };
  return { default: fns, ...fns };
});

// The real registry repo pulls in better-sqlite3, whose native binary is built
// for Electron's ABI and cannot load under vitest. makeInstallDeps is the real
// one here — the forbidden roots under test must be the installer's — and it
// only reads the repo through a closure the link flow never calls.
vi.mock("../../pluginRegistryRepo", () => ({
  getById: () => null,
}));

const { assertBuiltOutput, linkDevFolder } = await import("../linkDevFolder");
const { BrowserWindow } = await import("electron");
const electronLog = (await import("electron-log")).default as unknown as {
  error: ReturnType<typeof vi.fn>;
};

const lstatSyncMock = lstatSync as unknown as ReturnType<typeof vi.fn>;
const fromWebContentsMock =
  BrowserWindow.fromWebContents as unknown as ReturnType<typeof vi.fn>;

// The installer's forbidden roots include process.resourcesPath, which is
// readonly in Electron's typings and absent under plain Node.
const mutableProcess = process as { resourcesPath: string | undefined };
const originalResourcesPath = mutableProcess.resourcesPath;

function makeRuntime() {
  return {
    linkDevDirectory: vi.fn(
      async (_dir: string): Promise<PluginMgmtLinkDevResult> => ({
        status: "linked",
        pluginId: "@acme/dev",
      })
    ),
    retire: vi.fn(async (_pluginId: string): Promise<void> => undefined),
    installFromDirectory: vi.fn(
      async (_dir: string, _source: "user" | "dev"): Promise<void> => undefined
    ),
    broadcastInstallProgress: vi.fn(
      (_payload: PluginMgmtInstallProgressPayload): void => undefined
    ),
  } satisfies Parameters<typeof linkDevFolder>[0];
}

let runtime: ReturnType<typeof makeRuntime>;

function picker(result: unknown) {
  return vi.fn(async () => result as Electron.OpenDialogReturnValue);
}

function pick(target: unknown) {
  return picker({ canceled: false, filePaths: [target] });
}

// `built: false` leaves the dist folder empty, standing in for a folder the
// developer has not run their bundler over yet.
function writeDevPlugin(
  dir: string,
  options: { enginesLore?: string; renderer?: string; built?: boolean } = {}
): string {
  mkdirSync(path.join(dir, "dist"), { recursive: true });
  writeFileSync(
    path.join(dir, "package.json"),
    JSON.stringify({
      name: "@acme/dev",
      version: "0.1.0",
      engines: { lore: options.enginesLore ?? "^1.0.0" },
      plugin: { main: "dist/main.js", renderer: options.renderer },
    })
  );
  if (options.built ?? true) {
    // Never loaded — the link flow only reads package.json and stats these.
    writeFileSync(path.join(dir, "dist", "main.js"), "");
    if (options.renderer) {
      writeFileSync(path.join(dir, options.renderer), "");
    }
  }
  return dir;
}

beforeEach(() => {
  // Canonical from the start: on macOS the temp root is itself a symlink, and
  // a lexically-resolved forbidden root would not match a realpath'd folder.
  workDir = realpathSync(
    mkdtempSync(path.join(os.tmpdir(), "lore-desktop-link-dev-"))
  );
  appHomeDir = path.join(workDir, "home");
  injectedHome = path.join(workDir, "injected-home");
  appDir = path.join(workDir, "app");
  resourcesDir = path.join(workDir, "resources");
  pluginsRoot = resolveUserPluginsRoot(path.join(workDir, "appData"));
  for (const dir of [
    appHomeDir,
    injectedHome,
    appDir,
    resourcesDir,
    pluginsRoot,
  ]) {
    mkdirSync(dir, { recursive: true });
  }
  mutableProcess.resourcesPath = resourcesDir;
  runtime = makeRuntime();
  lstatSyncMock.mockClear();
  fromWebContentsMock.mockReset();
  electronLog.error.mockClear();
});

afterEach(() => {
  mutableProcess.resourcesPath = originalResourcesPath;
  rmSync(workDir, { recursive: true, force: true });
});

describe("linkDevFolder dialog", () => {
  it("asks main's own folder picker, seeded with the injected home", async () => {
    const showOpenDialog = picker({ canceled: true, filePaths: [] });

    await expect(
      linkDevFolder(runtime, { showOpenDialog, homeDir: injectedHome })
    ).resolves.toEqual({ status: "canceled" });

    // null parent: a caller with no sender gets an unparented dialog.
    expect(showOpenDialog).toHaveBeenCalledWith(null, {
      properties: ["openDirectory"],
      defaultPath: injectedHome,
    });
    expect(fromWebContentsMock).not.toHaveBeenCalled();
    expect(runtime.linkDevDirectory).not.toHaveBeenCalled();
  });

  it("falls back to the app's home path", async () => {
    const showOpenDialog = picker({ canceled: true, filePaths: [] });

    await linkDevFolder(runtime, { showOpenDialog });

    expect(showOpenDialog).toHaveBeenCalledWith(null, {
      properties: ["openDirectory"],
      defaultPath: appHomeDir,
    });
  });

  it("attaches the picker to the sender's window", async () => {
    const senderWindow = { id: 1 } as unknown as Electron.BrowserWindow;
    fromWebContentsMock.mockReturnValue(senderWindow);
    const sender = {} as Electron.WebContents;
    const showOpenDialog = picker({ canceled: true, filePaths: [] });

    await linkDevFolder(runtime, { showOpenDialog, sender });

    expect(fromWebContentsMock).toHaveBeenCalledWith(sender);
    expect(showOpenDialog).toHaveBeenCalledWith(senderWindow, {
      properties: ["openDirectory"],
      defaultPath: appHomeDir,
    });
  });

  it("cancels and logs when the sender has no window", async () => {
    fromWebContentsMock.mockReturnValue(null);
    const showOpenDialog = picker({ canceled: false, filePaths: ["/nope"] });

    await expect(
      linkDevFolder(runtime, {
        showOpenDialog,
        sender: {} as Electron.WebContents,
      })
    ).resolves.toEqual({ status: "canceled" });

    expect(showOpenDialog).not.toHaveBeenCalled();
    expect(runtime.linkDevDirectory).not.toHaveBeenCalled();
    expect(electronLog.error).toHaveBeenCalledWith(
      "Could not find the BrowserWindow instance for the sender."
    );
  });

  it("reports cancellation when the dialog returns no path", async () => {
    await expect(
      linkDevFolder(runtime, {
        showOpenDialog: picker({ canceled: false, filePaths: [] }),
        homeDir: injectedHome,
      })
    ).resolves.toEqual({ status: "canceled" });
    expect(runtime.linkDevDirectory).not.toHaveBeenCalled();
  });
});

describe("linkDevFolder folder shape", () => {
  const badShapes: [string, unknown][] = [
    ["a relative path", path.join("relative", "plugin")],
    ["a path containing NUL", "/tmp/plug\0in"],
    ["a non-string path", 42],
  ];

  it.each(badShapes)("rejects %s", async (_label, target) => {
    await expect(
      linkDevFolder(runtime, {
        showOpenDialog: pick(target),
        homeDir: injectedHome,
      })
    ).rejects.toThrow("Invalid plugin folder");
    expect(runtime.linkDevDirectory).not.toHaveBeenCalled();
  });

  it("refuses a malformed path before touching the filesystem", async () => {
    await expect(
      linkDevFolder(runtime, {
        showOpenDialog: pick(path.join("relative", "plugin")),
        homeDir: injectedHome,
      })
    ).rejects.toThrow("Invalid plugin folder");

    expect(lstatSyncMock).not.toHaveBeenCalled();
  });
});

describe("linkDevFolder missing folders", () => {
  it("rejects a folder that does not exist", async () => {
    await expect(
      linkDevFolder(runtime, {
        showOpenDialog: pick(path.join(workDir, "nowhere")),
        homeDir: injectedHome,
      })
    ).rejects.toThrow("Plugin folder not found");
    expect(runtime.linkDevDirectory).not.toHaveBeenCalled();
  });

  it("rejects a dangling symlink", async () => {
    const link = path.join(workDir, "dangling");
    symlinkSync(path.join(workDir, "nowhere"), link);

    await expect(
      linkDevFolder(runtime, {
        showOpenDialog: pick(link),
        homeDir: injectedHome,
      })
    ).rejects.toThrow("Plugin folder not found");
    expect(runtime.linkDevDirectory).not.toHaveBeenCalled();
  });
});

describe("linkDevFolder non-directories", () => {
  it("rejects a plain file", async () => {
    const file = path.join(workDir, "plugin.txt");
    writeFileSync(file, "x");

    await expect(
      linkDevFolder(runtime, {
        showOpenDialog: pick(file),
        homeDir: injectedHome,
      })
    ).rejects.toThrow(/^Not a folder: /);
    expect(runtime.linkDevDirectory).not.toHaveBeenCalled();
  });

  it("rejects a symlink that resolves to a file", async () => {
    const file = path.join(workDir, "plugin.txt");
    writeFileSync(file, "x");
    const link = path.join(workDir, "link-to-file");
    symlinkSync(file, link);

    await expect(
      linkDevFolder(runtime, {
        showOpenDialog: pick(link),
        homeDir: injectedHome,
      })
    ).rejects.toThrow(`Not a folder: ${link}`);
    expect(runtime.linkDevDirectory).not.toHaveBeenCalled();
  });
});

describe("linkDevFolder forbidden roots", () => {
  const FORBIDDEN =
    "Refusing to link a folder inside the app or the installed-plugins root";

  const cases: [string, () => string][] = [
    [
      "a folder inside the installed-plugins root",
      () => path.join(pluginsRoot, "@acme", "dev"),
    ],
    ["the installed-plugins root itself", () => pluginsRoot],
    ["a folder inside the app path", () => path.join(appDir, "plugins", "dev")],
    [
      "a folder inside the packaged resources",
      () => path.join(resourcesDir, "plugins", "dev"),
    ],
  ];

  it.each(cases)("refuses %s", async (_label, target) => {
    const dir = writeDevPlugin(target());

    await expect(
      linkDevFolder(runtime, {
        showOpenDialog: pick(dir),
        homeDir: injectedHome,
      })
    ).rejects.toThrow(FORBIDDEN);
    expect(runtime.linkDevDirectory).not.toHaveBeenCalled();
  });

  it("refuses a symlink that resolves into the installed-plugins root", async () => {
    const inside = writeDevPlugin(path.join(pluginsRoot, "@acme", "dev"));
    const link = path.join(workDir, "sneaky");
    symlinkSync(inside, link);

    await expect(
      linkDevFolder(runtime, {
        showOpenDialog: pick(link),
        homeDir: injectedHome,
      })
    ).rejects.toThrow(FORBIDDEN);
    expect(runtime.linkDevDirectory).not.toHaveBeenCalled();
  });

  it("links the realpath of a symlink that resolves outside the roots", async () => {
    const real = writeDevPlugin(path.join(workDir, "workspace", "dev-plugin"));
    const link = path.join(workDir, "link-ok");
    symlinkSync(real, link);

    await expect(
      linkDevFolder(runtime, {
        showOpenDialog: pick(link),
        homeDir: injectedHome,
      })
    ).resolves.toEqual({ status: "linked", pluginId: "@acme/dev" });
    expect(runtime.linkDevDirectory).toHaveBeenCalledWith(real);
  });
});

describe("linkDevFolder manifest", () => {
  it("rejects a folder with no manifest", async () => {
    const dir = path.join(workDir, "workspace", "no-manifest");
    mkdirSync(dir, { recursive: true });

    const error = await linkDevFolder(runtime, {
      showOpenDialog: pick(dir),
      homeDir: injectedHome,
    }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(Error);
    const { message } = error as Error;
    expect(typeof message).toBe("string");
    expect(message).toContain("package.json");
    expect(runtime.linkDevDirectory).not.toHaveBeenCalled();
  });

  it("rejects a manifest the host version cannot satisfy", async () => {
    const dir = writeDevPlugin(path.join(workDir, "workspace", "dev-plugin"), {
      enginesLore: "^99.0.0",
    });

    await expect(
      linkDevFolder(runtime, {
        showOpenDialog: pick(dir),
        homeDir: injectedHome,
      })
    ).rejects.toThrow("^99.0.0");
    expect(runtime.linkDevDirectory).not.toHaveBeenCalled();
  });
});

describe("linkDevFolder built output", () => {
  const MISSING_MAIN = "Build the plugin first (missing dist/main.js)";

  function devPluginPath(): string {
    return path.join(workDir, "workspace", "dev-plugin");
  }

  function link(dir: string): Promise<PluginMgmtLinkDevResult> {
    return linkDevFolder(runtime, {
      showOpenDialog: pick(dir),
      homeDir: injectedHome,
    });
  }

  it("refuses a folder whose main entry was never built", async () => {
    const dir = writeDevPlugin(devPluginPath(), { built: false });

    const error = await link(dir).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe(MISSING_MAIN);
    // The message names the manifest's own relative entry, never a path on
    // the developer's disk.
    expect((error as Error).message).not.toContain(dir);
    expect(runtime.linkDevDirectory).not.toHaveBeenCalled();
  });

  it("refuses a folder whose built main was removed after it was written", async () => {
    const dir = writeDevPlugin(devPluginPath());
    rmSync(path.join(dir, "dist", "main.js"));

    await expect(link(dir)).rejects.toThrow(new Error(MISSING_MAIN));
    expect(runtime.linkDevDirectory).not.toHaveBeenCalled();
  });

  it("refuses a declared renderer entry that is not built", async () => {
    const dir = writeDevPlugin(devPluginPath(), {
      renderer: "dist/renderer.js",
    });
    rmSync(path.join(dir, "dist", "renderer.js"));

    await expect(link(dir)).rejects.toThrow(
      new Error("Build the plugin first (missing dist/renderer.js)")
    );
    expect(runtime.linkDevDirectory).not.toHaveBeenCalled();
  });

  it("links a folder with both main and renderer built", async () => {
    const dir = writeDevPlugin(devPluginPath(), {
      renderer: "dist/renderer.js",
    });

    await expect(link(dir)).resolves.toEqual({
      status: "linked",
      pluginId: "@acme/dev",
    });
  });

  it("needs only main when the manifest declares no renderer", async () => {
    const dir = writeDevPlugin(devPluginPath());

    await expect(link(dir)).resolves.toEqual({
      status: "linked",
      pluginId: "@acme/dev",
    });
  });

  it("refuses a directory standing in for the main entry", async () => {
    const dir = writeDevPlugin(devPluginPath(), { built: false });
    mkdirSync(path.join(dir, "dist", "main.js"));

    await expect(link(dir)).rejects.toThrow(new Error(MISSING_MAIN));
    expect(runtime.linkDevDirectory).not.toHaveBeenCalled();
  });

  it("refuses a symlinked main entry rather than following it", async () => {
    const dir = writeDevPlugin(devPluginPath(), { built: false });
    const real = path.join(workDir, "elsewhere-main.js");
    writeFileSync(real, "");
    symlinkSync(real, path.join(dir, "dist", "main.js"));

    await expect(link(dir)).rejects.toThrow(new Error(MISSING_MAIN));
    expect(runtime.linkDevDirectory).not.toHaveBeenCalled();
  });
});

// The picker flow cannot reach this branch — parseManifest refuses absolute
// and ".."-bearing entries — so the containment assert is driven directly.
describe("assertBuiltOutput containment", () => {
  const INVALID_FOLDER = "Invalid plugin folder";

  function manifestWith(entries: {
    main: string;
    renderer?: string;
  }): PluginManifest {
    return {
      id: "@acme/dev",
      version: "0.1.0",
      enginesLore: "^1.0.0",
      ...entries,
    } as unknown as PluginManifest;
  }

  let dir: string;

  beforeEach(() => {
    dir = writeDevPlugin(path.join(workDir, "plugin"));
    // Real, readable files outside the folder: only the containment assert can
    // refuse these, a stat on its own would accept them.
    writeFileSync(path.join(workDir, "outside.js"), "");
    writeFileSync(path.join(workDir, "renderer-outside.js"), "");
  });

  it("refuses a main entry that escapes the folder", () => {
    expect(() =>
      assertBuiltOutput(dir, manifestWith({ main: "../outside.js" }))
    ).toThrow(new Error(INVALID_FOLDER));
  });

  it("refuses an absolute main entry", () => {
    expect(() =>
      assertBuiltOutput(
        dir,
        manifestWith({ main: path.join(workDir, "outside.js") })
      )
    ).toThrow(new Error(INVALID_FOLDER));
  });

  it("refuses a renderer entry that escapes the folder", () => {
    expect(() =>
      assertBuiltOutput(
        dir,
        manifestWith({
          main: "dist/main.js",
          renderer: "../renderer-outside.js",
        })
      )
    ).toThrow(new Error(INVALID_FOLDER));
  });

  it("accepts an entry that stays inside the folder", () => {
    expect(() =>
      assertBuiltOutput(dir, manifestWith({ main: "dist/main.js" }))
    ).not.toThrow();
  });

  it("refuses an entry reached through a symlink out of the folder", () => {
    const linked = path.join(workDir, "symlinked");
    mkdirSync(linked, { recursive: true });
    const outside = path.join(workDir, "outside-dist");
    mkdirSync(outside, { recursive: true });
    writeFileSync(path.join(outside, "main.js"), "");
    // Only the realpath layer can refuse this: through the link, dist/main.js
    // is a regular file lexically inside the folder.
    symlinkSync(outside, path.join(linked, "dist"));

    expect(() =>
      assertBuiltOutput(linked, manifestWith({ main: "dist/main.js" }))
    ).toThrow(new Error(INVALID_FOLDER));
  });
});

// Symlink containment, driven through the real picker flow: a lexically-inside
// entry can still resolve outside the folder, and lstat on the leaf cannot see
// it when the symlink is a directory further up the path.
describe("linkDevFolder symlinked build output", () => {
  const INVALID_FOLDER = "Invalid plugin folder";

  // package.json only: each test puts a symlink where writeDevPlugin would
  // have written a real dist directory.
  function writeManifestOnly(dir: string, renderer?: string): string {
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      path.join(dir, "package.json"),
      JSON.stringify({
        name: "@acme/dev",
        version: "0.1.0",
        engines: { lore: "^1.0.0" },
        plugin: { main: "dist/main.js", renderer },
      })
    );
    return dir;
  }

  function outsideDir(name: string, file: string): string {
    const dir = path.join(workDir, name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, file), "");
    return dir;
  }

  function devPluginPath(): string {
    return path.join(workDir, "workspace", "dev-plugin");
  }

  function link(dir: string): Promise<PluginMgmtLinkDevResult> {
    return linkDevFolder(runtime, {
      showOpenDialog: pick(dir),
      homeDir: injectedHome,
    });
  }

  it("refuses a dist symlinked to a folder outside the plugin", async () => {
    const dir = writeManifestOnly(devPluginPath());
    symlinkSync(outsideDir("outside-dist", "main.js"), path.join(dir, "dist"));

    // Positive control: the entry reads as a regular file through the link, so
    // only the realpath check can refuse this folder.
    expect(lstatSync(path.join(dir, "dist", "main.js")).isFile()).toBe(true);

    await expect(link(dir)).rejects.toThrow(new Error(INVALID_FOLDER));
    expect(runtime.linkDevDirectory).not.toHaveBeenCalled();
  });

  it("refuses a renderer entry reached through a symlink out of the plugin", async () => {
    const dir = writeManifestOnly(devPluginPath(), "ui/renderer.js");
    mkdirSync(path.join(dir, "dist"));
    writeFileSync(path.join(dir, "dist", "main.js"), "");
    symlinkSync(outsideDir("outside-ui", "renderer.js"), path.join(dir, "ui"));

    await expect(link(dir)).rejects.toThrow(new Error(INVALID_FOLDER));
    expect(runtime.linkDevDirectory).not.toHaveBeenCalled();
  });

  it("links a dist symlinked to a folder inside the plugin", async () => {
    const dir = writeManifestOnly(devPluginPath());
    mkdirSync(path.join(dir, "build"));
    writeFileSync(path.join(dir, "build", "main.js"), "");
    // Relative, as a developer's own `ln -s build dist` would be.
    symlinkSync("./build", path.join(dir, "dist"));

    await expect(link(dir)).resolves.toEqual({
      status: "linked",
      pluginId: "@acme/dev",
    });
    expect(runtime.linkDevDirectory).toHaveBeenCalledWith(dir);
  });

  it("links a folder whose dist is a real directory", async () => {
    const dir = writeDevPlugin(devPluginPath());

    await expect(link(dir)).resolves.toEqual({
      status: "linked",
      pluginId: "@acme/dev",
    });
    expect(runtime.linkDevDirectory).toHaveBeenCalledWith(dir);
  });
});

describe("linkDevFolder dialog guard", () => {
  // A picker that stays open until the test resolves it, so a second invoke
  // runs while the first dialog is still up.
  function parkedPicker() {
    let release!: (value: Electron.OpenDialogReturnValue) => void;
    const parked = new Promise<Electron.OpenDialogReturnValue>((resolve) => {
      release = resolve;
    });
    return { showOpenDialog: vi.fn(() => parked), release };
  }

  it("refuses a second pick while one dialog is open and accepts one after it closes", async () => {
    const { showOpenDialog, release } = parkedPicker();

    const first = linkDevFolder(runtime, {
      showOpenDialog,
      homeDir: injectedHome,
    });

    // Released in a finally: a failing assertion here would otherwise leave the
    // picker parked and the module-level flag set, poisoning every later test.
    try {
      await expect(
        linkDevFolder(runtime, { showOpenDialog, homeDir: injectedHome })
      ).rejects.toThrow(new Error("A plugin folder dialog is already open"));
      expect(showOpenDialog).toHaveBeenCalledTimes(1);
    } finally {
      release({ canceled: true, filePaths: [] });
      await first.catch(() => undefined);
    }

    await expect(first).resolves.toEqual({ status: "canceled" });

    const reopened = picker({ canceled: true, filePaths: [] });
    await expect(
      linkDevFolder(runtime, {
        showOpenDialog: reopened,
        homeDir: injectedHome,
      })
    ).resolves.toEqual({ status: "canceled" });
    expect(reopened).toHaveBeenCalledTimes(1);
  });

  it("releases the guard when the first pick fails validation", async () => {
    const file = path.join(workDir, "plugin.txt");
    writeFileSync(file, "x");

    await expect(
      linkDevFolder(runtime, {
        showOpenDialog: pick(file),
        homeDir: injectedHome,
      })
    ).rejects.toThrow(/^Not a folder: /);

    const dir = writeDevPlugin(path.join(workDir, "workspace", "dev-plugin"));
    await expect(
      linkDevFolder(runtime, {
        showOpenDialog: pick(dir),
        homeDir: injectedHome,
      })
    ).resolves.toEqual({ status: "linked", pluginId: "@acme/dev" });
  });
});

describe("linkDevFolder success", () => {
  it("hands the folder to the runtime and copies nothing", async () => {
    const dir = writeDevPlugin(path.join(workDir, "workspace", "dev-plugin"));

    await expect(
      linkDevFolder(runtime, {
        showOpenDialog: pick(dir),
        homeDir: injectedHome,
      })
    ).resolves.toEqual({ status: "linked", pluginId: "@acme/dev" });

    expect(runtime.linkDevDirectory).toHaveBeenCalledTimes(1);
    expect(runtime.linkDevDirectory).toHaveBeenCalledWith(dir);
    // Positive control for the shape test's "no lstat call": the wrapper is
    // live, so not.toHaveBeenCalled() there means the check really ran first.
    expect(lstatSyncMock).toHaveBeenCalledWith(dir);
    expect(readdirSync(pluginsRoot)).toEqual([]);
    expect(readdirSync(appDir)).toEqual([]);
  });
});
