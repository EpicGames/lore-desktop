// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import path from "node:path";

// Stable userData dir name for all persisted state, incl. the Redux DB
// (app_state.db) and user-installed plugins. userData defaults to
// {appData}/{app.getName()}, but app.setName("Lore Desktop") runs after
// setupDatabase(), so the DB path used to depend on init ordering and the
// package.json name — orphaning local repos on reinstall or dev/packaged
// switches. Lives here (not in appIdentity.ts) so Electron-free tooling can
// import it.
export const STABLE_USER_DATA_DIR = "lore-desktop";

// Mirrors Electron's app.getPath("appData") so dev tooling that runs without
// Electron lands on the same folder.
export function resolveAppDataDir(input: {
  platform: NodeJS.Platform;
  homedir: string;
  env: NodeJS.ProcessEnv;
}): string {
  const { platform, homedir, env } = input;

  switch (platform) {
    case "darwin":
      return path.join(homedir, "Library", "Application Support");
    case "win32":
      return env.APPDATA && env.APPDATA.length > 0
        ? env.APPDATA
        : path.join(homedir, "AppData", "Roaming");
    default:
      return env.XDG_CONFIG_HOME && env.XDG_CONFIG_HOME.length > 0
        ? env.XDG_CONFIG_HOME
        : path.join(homedir, ".config");
  }
}

export function resolveUserPluginsRoot(appData: string): string {
  return path.join(appData, STABLE_USER_DATA_DIR, "plugins");
}
