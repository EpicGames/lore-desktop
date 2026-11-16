// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { existsSync } from "node:fs";
import path from "node:path";

import semver from "semver";

import { CliCommandError } from "./args";

import type { PluginManifest } from "../types";

export const MAIN_OUTPUT = "dist/main.js";
export const RENDERER_OUTPUT = "dist/renderer.js";

// Validates that engines.lore is a valid semver range; build-time check
// before writing to ensure the plugin's compatibility declaration is sound.
export function assertEngineRange(
  pluginDir: string,
  manifest: PluginManifest
): void {
  const pkgPath = path.join(pluginDir, "package.json");

  if (semver.validRange(manifest.enginesLore) === null) {
    throw new CliCommandError(
      `package.json "engines.lore" must be a valid semver range (got ${JSON.stringify(manifest.enginesLore)}) at ${pkgPath}`
    );
  }
}

// Validates that main and renderer paths match what build writes; build always
// writes main to dist/main.js and renderer (when src/renderer.ts/tsx exists)
// to dist/renderer.js. The manifest must declare these paths or the plugin
// will build clean but fail at load.
export function assertDeclaredOutputs(
  pluginDir: string,
  manifest: PluginManifest
): void {
  const pkgPath = path.join(pluginDir, "package.json");
  const hasRendererSource =
    existsSync(path.join(pluginDir, "src", "renderer.ts")) ||
    existsSync(path.join(pluginDir, "src", "renderer.tsx"));

  if (manifest.main !== MAIN_OUTPUT) {
    throw new CliCommandError(
      `package.json "plugin.main" must be "${MAIN_OUTPUT}", where lore-plugin build writes the main tier (got ${JSON.stringify(manifest.main)}) at ${pkgPath}`
    );
  }

  if (hasRendererSource && manifest.renderer !== RENDERER_OUTPUT) {
    throw new CliCommandError(
      `package.json "plugin.renderer" must be "${RENDERER_OUTPUT}", where lore-plugin build writes the renderer entry (got ${JSON.stringify(manifest.renderer)}) at ${pkgPath}`
    );
  }

  if (!hasRendererSource && manifest.renderer !== undefined) {
    throw new CliCommandError(
      `package.json declares "plugin.renderer" but neither src/renderer.ts nor src/renderer.tsx exists at ${pkgPath}`
    );
  }
}
