// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Single construction point for renderer-side access gates: parses the
// manifest's validated grant strings and wires denials into console.warn
// so every enforcement site logs uniformly.

import { makeGate, parseAccess } from "@shared/plugins/accessGate";

import type { AccessGate } from "@shared/plugins/accessGate";

export function makeLoggingGate(
  pluginId: string,
  access: readonly string[]
): AccessGate {
  return makeGate(
    { pluginId, grants: parseAccess(access) },
    {
      onDenial(denial) {
        // Format is deliberately byte-identical to the main process's
        // logDenial() line (src/main/plugins/denialLogger.ts), so that one
        // grep for `[plugins] denial pluginId=` finds denials from BOTH
        // processes. Only the SINK differs, and only because it must:
        // electron-log is main-only.
        //
        // `verb` is not dropped — a grant string is `<verb>:<key>`, so the
        // verb is the prefix of missingGrant and remains recoverable.
        console.warn(
          `[plugins] denial pluginId=${denial.pluginId} category=access target=${denial.key} reason=missing grant "${denial.missingGrant}"`
        );
      },
    }
  );
}
