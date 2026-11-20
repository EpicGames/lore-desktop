// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// A Lore API key for non-interactive login. Taken from the environment rather
// than argv: a process's arguments are readable by every local user (ps,
// /proc/<pid>/cmdline, Task Manager), its environment only by the same user.
export const TOKEN_ENV_VAR = "LORE_DESKTOP_TOKEN";

// Removed once read, so the lore workers and anything else main spawns do not
// inherit the key.
export function takeTokenFromEnvironment(
  env: NodeJS.ProcessEnv = process.env
): string | undefined {
  const value = env[TOKEN_ENV_VAR];
  delete env[TOKEN_ENV_VAR];
  return value ? value : undefined;
}

export const IGNORED_TOKEN_ARGUMENT_WARNING = `--token/-t is no longer read because command-line arguments are visible to other processes; set ${TOKEN_ENV_VAR} instead.`;
