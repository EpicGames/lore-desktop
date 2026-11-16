// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { statSync } from "node:fs";

// Absent, unreadable and not-a-directory are the same answer to every caller:
// there is nothing here to walk.
export function isDirectory(target: string): boolean {
  try {
    return statSync(target).isDirectory();
  } catch {
    return false;
  }
}
