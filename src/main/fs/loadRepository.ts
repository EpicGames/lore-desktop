// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import path from "path";

import {
  getErrorMessage,
  isRepositoryCheckInconclusiveError,
  REPOSITORY_CHECK_INCONCLUSIVE_ERROR,
} from "@shared/loreErrors";
import log from "electron-log";

import {
  admitRepository,
  checkAdmissible,
  hasDialogTicket,
  isKnownRepositoryPath,
  recordMissingIdentity,
  redeemDialogTicket,
} from "./repositoryRegistry";
import { displayPath } from "../utils/displayPath";
import { normalizeRepositoryPath } from "../utils/normalizeRepositoryPath";
import { checkRepositoryRoot } from "../utils/repositoryRoot";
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

function isLoadedRoot(loadedRoot: string, candidate: unknown): boolean {
  if (!loadedRoot || !isSafeRepositoryPathShape(candidate)) return false;
  return (
    candidate === loadedRoot ||
    normalizeRepositoryPath(candidate) === normalizeRepositoryPath(loadedRoot)
  );
}

// A repository main has no record of (listed before the registry existed, or
// typed into a create form): the user is asked in main's own dialog, naming the
// normalised path, before it becomes the root that file and Lore writes are
// confined to.
async function confirmUnknown(
  rawPath: unknown,
  askUser: (shownPath: string) => Promise<boolean>,
  isRepository: (repoPath: string) => Promise<boolean>
): Promise<boolean> {
  const admissible = checkAdmissible(rawPath);
  if (!admissible) return false;
  // A virtualized repository's marker lives outside the workspace, so this
  // falls back to the shared SDK check (repositoryRoot.ts), which caches the
  // "yes" that activate()'s check below reuses instead of asking twice.
  const outcome = await checkRepositoryRoot(admissible.path, isRepository);
  // Thrown, not returned false: unlike a genuine refusal this is worth
  // retrying, so it must reach the renderer distinctly.
  if (outcome === "inconclusive") {
    throw new Error(
      `${REPOSITORY_CHECK_INCONCLUSIVE_ERROR}: ${admissible.path}`
    );
  }
  if (outcome !== "repository") {
    return false;
  }
  const approved = await askUser(displayPath(admissible.path)).catch(
    (error: unknown) => {
      log.error("Repository admission dialog failed:", error);
      return false;
    }
  );
  return approved && admitRepository(admissible.path, "confirmed") !== null;
}

// LOAD_REPOSITORY. The renderer drives it, so on its own it never authorises a
// root: the path must already be registered, be a dialog pick main is holding a
// ticket for, sit inside the registered root that is loaded, or be the root
// already loaded. Anything else needs the user's yes in main's own dialog.
export async function loadRepository(
  rawPath: unknown,
  loadedRoot: string,
  activate: (repoPath: string) => boolean | Promise<boolean>,
  askUser: (shownPath: string) => Promise<boolean>,
  isRepository: (repoPath: string) => Promise<boolean>
): Promise<boolean> {
  // Decided against the root loaded before this request switches it.
  const nested = await isNestedInKnownRepository(loadedRoot, rawPath);
  const authorized =
    nested ||
    isLoadedRoot(loadedRoot, rawPath) ||
    hasDialogTicket(rawPath) ||
    (isSafeRepositoryPathShape(rawPath) && isKnownRepositoryPath(rawPath)) ||
    (await confirmUnknown(rawPath, askUser, isRepository));
  if (!authorized) {
    log.warn(`Refused to load repository: ${displayPath(rawPath)}`);
    return false;
  }
  try {
    if (!(await activate(rawPath as string))) return false;
  } catch (error) {
    // Let an inconclusive check through distinctly; swallow any other
    // activation failure into a flat refusal, as before.
    if (isRepositoryCheckInconclusiveError(getErrorMessage(error))) throw error;
    log.error("Failed to initialize project:", error);
    return false;
  }
  redeemDialogTicket(rawPath);
  if (nested) admitRepository(rawPath, "nested");
  recordMissingIdentity(rawPath);
  return true;
}
