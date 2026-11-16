// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Shared sanitizer + level-switched emitter for every host-side surface
// that accepts arbitrary log arguments from a plugin.
//
// Stripping control bytes and line-breaks is a security boundary: without
// it a plugin could emit "\n[@trusted/plugin] forged message" and
// impersonate another plugin's prefix in the host log.

import log from "electron-log";

import type { LogLevel } from "@lore-vcs/desktop-plugins-sdk";

// Allow-list mirroring @lore-vcs/desktop-plugins-sdk's LogLevel union. The PLUGIN_LOG
// handler validates the envelope's level against this before forwarding, so
// electron-log never sees arbitrary input from the renderer.
export const ALLOWED_LOG_LEVELS: readonly LogLevel[] = [
  "info",
  "warn",
  "error",
  "debug",
];

export function isAllowedLogLevel(value: unknown): value is LogLevel {
  return (
    typeof value === "string" &&
    (ALLOWED_LOG_LEVELS as readonly string[]).includes(value)
  );
}

// Match full ANSI escape sequences BEFORE falling back to single control
// chars. If the char class comes first, it greedily eats the leading ESC
// (0x1b) and leaves `[31m` etc. in the output.
// eslint-disable-next-line no-control-regex
const ANSI_CONTROL = /\x1b\[[0-9;]*[A-Za-z]|[\x00-\x08\x0b-\x1f\x7f]/g;

export function sanitizeLogArg(v: unknown): string {
  const raw =
    typeof v === "string"
      ? v
      : v instanceof Error
        ? (v.stack ?? v.message)
        : (() => {
            try {
              return JSON.stringify(v);
            } catch {
              return String(v);
            }
          })();
  return raw.replace(ANSI_CONTROL, "").replace(/[\r\n]+/g, " ");
}

export function emitPluginLog(
  pluginId: string,
  level: LogLevel,
  args: readonly unknown[]
): void {
  const prefix = `[${pluginId}]`;
  const line = args.map(sanitizeLogArg).join(" ");
  switch (level) {
    case "info":
      log.info(prefix, line);
      break;
    case "warn":
      log.warn(prefix, line);
      break;
    case "error":
      log.error(prefix, line);
      break;
    case "debug":
      log.debug(prefix, line);
      break;
  }
}
