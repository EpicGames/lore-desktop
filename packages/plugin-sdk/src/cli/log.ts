// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// One prefix for every command, so the CLI's own output is greppable out of
// the bundler and compiler noise around it. Warnings use console.error so they
// land on stderr with the failures.

export function log(message: string): void {
  console.log(`[lore-plugin] ${message}`);
}

export function warn(message: string): void {
  console.error(`[lore-plugin] warning: ${message}`);
}
