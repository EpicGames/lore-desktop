// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { hiResNow } from "../utils/hiResNow";

let firstUsableMarked = false;

export function markFirstUsable(screen: "tree" | "repositoryList"): void {
  if (firstUsableMarked) return;

  firstUsableMarked = true;

  try {
    window.api.recordObservability?.({
      kind: "firstUsable",
      at: hiResNow(),
      screen,
    });
  } catch {
    // Observability is best-effort.
  }
}

export function resetFirstUsableForTests(): void {
  firstUsableMarked = false;
}
