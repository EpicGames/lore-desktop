// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Runtime allow-list shared with main (which cannot see the merged type);
// the compile-time exhaustiveness pairing lives in the renderer aggregation
// file (hostContract.ts).
export const hostEventKeyFlags = {
  "repository.opened": true,
  "repository.changed": true,
  "repository.closed": true,
  "file.opened": true,
  "branches.updated": true,
  "branch.switched": true,
  "fs.changed": true,
  "workspace.viewChanged": true,
} as const;

export const hostEventKeys = Object.keys(hostEventKeyFlags);
