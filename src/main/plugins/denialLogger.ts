// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import log from "electron-log";

// Denial logs include plugin id, category, target, and a human-readable
// reason. Shared helper so the router and dispatcher emit uniform lines.
export type DenialCategory = "access" | "namespace" | "events";

export function logDenial(
  pluginId: string,
  category: DenialCategory,
  target: string,
  reason: string
): void {
  log.warn(
    `[plugins] denial pluginId=${pluginId} category=${category} target=${target} reason=${reason}`
  );
}
