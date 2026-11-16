// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Single construction point for main-side access gates: parses the
// manifest's validated grant strings and wires denials into logDenial so
// every enforcement site logs uniformly.

import { makeGate, parseAccess } from "@shared/plugins/accessGate";

import { logDenial } from "./denialLogger";

import type { AccessGate } from "@shared/plugins/accessGate";

export function makeLoggingGate(
  pluginId: string,
  access: readonly string[]
): AccessGate {
  return makeGate(
    { pluginId, grants: parseAccess(access) },
    {
      onDenial(denial) {
        logDenial(
          pluginId,
          "access",
          denial.key,
          `missing grant "${denial.missingGrant}"`
        );
      },
    }
  );
}
