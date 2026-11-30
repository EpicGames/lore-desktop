// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type { InvokeArguments } from "@shared/invoke";

export function formatInvokeEnd(
  args: Pick<InvokeArguments, "loreLibCall" | "commandId">,
  outcome: { status: number; cancelled: boolean; durationMs: number }
): string {
  const result = outcome.cancelled ? "cancelled" : `status ${outcome.status}`;
  return `Lore (${args.loreLibCall}) ${args.commandId} ended: ${result} in ${Math.round(outcome.durationMs)} ms`;
}
