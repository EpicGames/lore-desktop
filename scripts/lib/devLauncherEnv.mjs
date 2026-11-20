// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Must match TOKEN_ENV_VAR in src/main/runtimeToken.ts.
export const TOKEN_ENV_VAR = "LORE_DESKTOP_TOKEN";

// Removes the token from `env` so nothing the launcher spawns without an
// explicit env inherits it. Only electron-vite gets it back: it spawns Electron
// with stdio "inherit" and the inherited env, and respawns it on every main
// rebuild, so the env is the only handoff that reaches each Electron instance.
export function splitDevLauncherEnv(env) {
  const token = env[TOKEN_ENV_VAR];
  delete env[TOKEN_ENV_VAR];
  const pluginBuildEnv = { ...env };
  const electronViteEnv = token
    ? { ...env, [TOKEN_ENV_VAR]: token }
    : { ...env };
  return { pluginBuildEnv, electronViteEnv };
}
