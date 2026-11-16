// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type { PluginRecord } from "@shared/plugins/pluginRecord";

export function filterPluginsByQuery(
  plugins: PluginRecord[],
  query: string
): PluginRecord[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return plugins;
  return plugins.filter(
    (plugin) =>
      plugin.id.toLowerCase().includes(needle) ||
      (plugin.description?.toLowerCase().includes(needle) ?? false)
  );
}
