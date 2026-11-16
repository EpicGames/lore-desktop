// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { shell } from "electron";
import log from "electron-log";

import { findKnownRepository } from "./repositoryRegistry";

import type { RepositoryActionResult } from "@shared/fs";

// Reveals rather than opens: showItemInFolder only selects the item in Finder
// or Explorer, so a path swapped for an executable, .app or symlink to one
// (e.g. on a network share, after registration) is shown, never launched. That
// is why no filesystem check runs first; the name rule was applied at admission.
export function openRepositoryFolder(key: unknown): RepositoryActionResult {
  const repoPath = findKnownRepository(key);
  if (!repoPath) {
    log.warn("Refused to open repository folder: not a known repository");
    return { ok: false, reason: "not-registered" };
  }
  shell.showItemInFolder(repoPath);
  return { ok: true };
}
