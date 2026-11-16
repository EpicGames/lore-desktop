// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type { PluginPhase } from "./pluginLifecycle";
import type { PluginSource } from "@lore-vcs/desktop-plugins-sdk";

export type { PluginSource };

// Built by main, read-only in the renderer. `phase` is null when the plugin
// is not loaded (user-disabled or failed to load); `error` carries why.
export interface PluginRecord {
  id: string;
  version: string;
  description?: string;
  source: PluginSource;
  userDisabled: boolean;
  phase: PluginPhase | null;
  error?: string;
  hasReadme: boolean;
  needsRestart: boolean;
}
