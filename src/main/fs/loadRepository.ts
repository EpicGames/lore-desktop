// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import path from "path";

import log from "electron-log";

import {
  admitRepository,
  isKnownRepositoryPath,
  redeemDialogTicket,
} from "./repositoryRegistry";
import { normalizeRepositoryPath } from "../utils/normalizeRepositoryPath";
import { resolveInsideDirectory } from "../utils/resolveInsideDirectory";
import { isSafeRepositoryPathShape } from "../utils/untrustedRepositoryPath";

// "Open as repository" on a nested repository: the renderer can only name it
// because it is inside the repository main has loaded, and that root must be
// registered itself, or a renderer-loaded root would vouch for its subfolders.
async function isNestedInKnownRepository(
  loadedRoot: string,
  candidate: unknown
): Promise<boolean> {
  if (!loadedRoot || !isSafeRepositoryPathShape(candidate)) return false;
  if (!isKnownRepositoryPath(loadedRoot)) return false;
  const root = normalizeRepositoryPath(loadedRoot);
  const relative = path.relative(root, normalizeRepositoryPath(candidate));
  // Empty: the loaded root itself. Absolute: another drive on Windows.
  if (!relative || path.isAbsolute(relative)) return false;
  try {
    await resolveInsideDirectory(root, relative);
    return true;
  } catch {
    return false;
  }
}

// LOAD_REPOSITORY. The renderer drives it, so on its own it never registers a
// repository; it only redeems a dialog ticket or admits a nested repository.
export async function loadRepository(
  rawPath: unknown,
  loadedRoot: string,
  activate: (repoPath: string) => boolean
): Promise<boolean> {
  // Decided against the root loaded before this request switches it.
  const nested = await isNestedInKnownRepository(loadedRoot, rawPath);
  try {
    if (!activate(rawPath as string)) return false;
  } catch (error) {
    log.error("Failed to initialize project:", error);
    return false;
  }
  redeemDialogTicket(rawPath);
  if (nested) admitRepository(rawPath, "nested");
  return true;
}
