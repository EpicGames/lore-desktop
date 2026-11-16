// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Path resolution for the scaffolding CLI. Nothing here prompts, writes or
// exits — the only I/O is the existsSync probes findWorkspaceRoot walks with.

import { existsSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

export interface Target {
  readonly parentRoot: string;
  readonly targetDir: string;
}

// Mirrors STABLE_USER_DATA_DIR in src/main/appIdentity.ts: the host pins
// Electron's userData to {appData}/lore-desktop, and installed plugins live in
// its plugins/ subdirectory.
const APP_USER_DATA_DIR = "lore-desktop";

export interface PlatformEnvironment {
  readonly platform: NodeJS.Platform;
  readonly env: NodeJS.ProcessEnv;
  readonly home: string;
}

function currentEnvironment(): PlatformEnvironment {
  return { platform: process.platform, env: process.env, home: homedir() };
}

// Electron's app.getPath("appData") per platform, without Electron. An empty
// variable counts as unset, as it does for Electron; `??` would turn it into a
// relative path.
function appDataDir({ platform, env, home }: PlatformEnvironment): string {
  switch (platform) {
    case "darwin":
      return path.join(home, "Library", "Application Support");
    case "win32":
      return env.APPDATA || path.join(home, "AppData", "Roaming");
    default:
      return env.XDG_CONFIG_HOME || path.join(home, ".config");
  }
}

export function userPluginsDir(
  environment: PlatformEnvironment = currentEnvironment()
): string {
  return path.join(appDataDir(environment), APP_USER_DATA_DIR, "plugins");
}

export function expandHome(input: string): string {
  if (input === "~") return homedir();
  if (input.startsWith("~/") || input.startsWith(`~${path.sep}`)) {
    return path.join(homedir(), input.slice(2));
  }
  return input;
}

export function resolveTarget(
  outDirFlag: string | undefined,
  scope: string,
  name: string
): Target {
  if (outDirFlag === undefined) {
    const parentRoot = process.cwd();
    return { parentRoot, targetDir: path.resolve(parentRoot, name) };
  }

  // An explicit root is a plugins root, not a plugin directory: the host scans
  // it one scope level deep, so the scaffold must land at <root>/@scope/name.
  const parentRoot = path.resolve(process.cwd(), expandHome(outDirFlag));
  return { parentRoot, targetDir: path.join(parentRoot, `@${scope}`, name) };
}

// Defence in depth. The plugin-id pattern already makes a traversing scope or
// name unrepresentable, so this can only fire if that pattern is ever widened —
// which is precisely when an unchecked join would start creating directories
// outside the root the user named.
//
// Stricter than the host's isPathInside (src/main/utils/resolveInsideDirectory):
// target === root is false here, because the scaffold must be a new directory
// beneath the root and never the root itself. The separator is appended only
// when absent so a filesystem root does not yield a "//" prefix that matches
// nothing.
export function isInsideRoot(root: string, target: string): boolean {
  const resolvedRoot = path.resolve(root);
  const resolvedTarget = path.resolve(target);
  const prefix = resolvedRoot.endsWith(path.sep)
    ? resolvedRoot
    : `${resolvedRoot}${path.sep}`;

  return resolvedTarget.startsWith(prefix);
}

const SDK_MANIFEST_PATH = path.join("packages", "plugin-sdk", "package.json");

// A pnpm-workspace.yaml alone identifies *a* workspace, not this one. Emitting
// `workspace:^` into an unrelated monorepo yields a protocol that workspace
// cannot resolve, so the SDK's own manifest has to be present too.
function isSdkWorkspaceRoot(dir: string): boolean {
  return (
    existsSync(path.join(dir, "pnpm-workspace.yaml")) &&
    existsSync(path.join(dir, SDK_MANIFEST_PATH))
  );
}

// Stops at the filesystem root, where dirname() becomes a fixed point.
export function findWorkspaceRoot(startDir: string): string | undefined {
  let current = path.resolve(startDir);

  for (;;) {
    if (isSdkWorkspaceRoot(current)) return current;
    const parent = path.dirname(current);
    if (parent === current) return undefined;
    current = parent;
  }
}

// tsconfig "extends" is resolved against the extending file and takes "/"
// separators on every platform, so the path is relative and POSIX.
export function workspaceTsconfigBase(
  targetDir: string,
  workspaceRoot: string
): string {
  const base = path.join(
    workspaceRoot,
    "packages",
    "plugins",
    "tsconfig.base.json"
  );
  return path.relative(targetDir, base).split(path.sep).join("/");
}
