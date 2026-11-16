// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { app } from "electron";
import log from "electron-log";

export {
  describeValidationFailure,
  validateEngine,
} from "@lore-vcs/desktop-plugins-sdk/manifest";
export type { ValidationResult } from "@lore-vcs/desktop-plugins-sdk/manifest";

let cachedHostVersion: string | null = null;

// Reads once from the host's own package.json via Electron's app module.
// app.getVersion() is the single source of truth for engines.lore comparison.
export function getHostVersion(): string {
  if (cachedHostVersion) return cachedHostVersion;
  cachedHostVersion = app.getVersion();
  log.info(`[plugins] host version: ${cachedHostVersion}`);
  return cachedHostVersion;
}
