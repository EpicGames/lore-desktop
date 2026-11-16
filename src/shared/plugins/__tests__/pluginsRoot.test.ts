// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  resolveAppDataDir,
  resolveUserPluginsRoot,
  STABLE_USER_DATA_DIR,
} from "../pluginsRoot";

const homedir = path.join(path.sep, "Users", "u");

describe("resolveAppDataDir", () => {
  it("darwin uses ~/Library/Application Support", () => {
    expect(resolveAppDataDir({ platform: "darwin", homedir, env: {} })).toBe(
      path.join(homedir, "Library", "Application Support")
    );
  });

  it("win32 prefers APPDATA and falls back to ~/AppData/Roaming", () => {
    expect(
      resolveAppDataDir({
        platform: "win32",
        homedir,
        env: { APPDATA: "C:\\Users\\u\\AppData\\Roaming" },
      })
    ).toBe("C:\\Users\\u\\AppData\\Roaming");
    expect(
      resolveAppDataDir({ platform: "win32", homedir, env: { APPDATA: "" } })
    ).toBe(path.join(homedir, "AppData", "Roaming"));
  });

  it("linux prefers XDG_CONFIG_HOME and falls back to ~/.config", () => {
    expect(
      resolveAppDataDir({
        platform: "linux",
        homedir,
        env: { XDG_CONFIG_HOME: "/xdg" },
      })
    ).toBe("/xdg");
    expect(resolveAppDataDir({ platform: "linux", homedir, env: {} })).toBe(
      path.join(homedir, ".config")
    );
  });
});

describe("resolveUserPluginsRoot", () => {
  it("is {appData}/lore-desktop/plugins", () => {
    expect(resolveUserPluginsRoot("/x")).toBe(
      path.join("/x", STABLE_USER_DATA_DIR, "plugins")
    );
    expect(STABLE_USER_DATA_DIR).toBe("lore-desktop");
  });

  it("composes with resolveAppDataDir on darwin", () => {
    const appData = resolveAppDataDir({ platform: "darwin", homedir, env: {} });
    expect(resolveUserPluginsRoot(appData)).toBe(
      path.join(
        homedir,
        "Library",
        "Application Support",
        "lore-desktop",
        "plugins"
      )
    );
  });
});
