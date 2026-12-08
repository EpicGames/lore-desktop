// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { hiResNow } from "./hiResNow";

// Fire-and-forget: an older preload (or a test) without the method, or a
// throwing one, must never affect the command's outcome. Its own module so
// tests that mock awaitLoreInvoke do not also stub this away.
export function recordCommandHandled(commandId: string): void {
  try {
    window.api.recordObservability?.({
      kind: "commandHandled",
      commandId,
      handledAt: hiResNow(),
    });
  } catch {
    // Observability is best-effort.
  }
}
