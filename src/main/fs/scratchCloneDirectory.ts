// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { randomUUID } from "crypto";
import { mkdir, rm } from "fs/promises";
import os from "os";
import path from "path";

import type { RepositoryActionResult } from "@shared/fs";

// Paths this process minted. Deleting one needs no registry entry, and only a
// minted path may be deleted this way, so the renderer cannot point it elsewhere.
const mintedScratchPaths: Record<string, true> = Object.create(null);

// Target for a one-off bare clone used only to resolve {repository,
// revision} before a real clone exists (see loreResolveRemoteRevision).
// repositoryClone creates the leaf directory itself, so only the parent is
// made here; deleteScratchClone removes the leaf afterward.
export async function createScratchCloneDirectory(): Promise<string> {
  const parent = path.join(os.tmpdir(), "lore-desktop-preview-clone");
  await mkdir(parent, { recursive: true });
  const target = path.join(parent, randomUUID());
  mintedScratchPaths[target] = true;
  return target;
}

export function isScratchClonePath(candidate: unknown): boolean {
  return typeof candidate === "string" && candidate in mintedScratchPaths;
}

// Gated on the SDK's repository check, like DELETE_REPOSITORY: a failed clone
// is cleaned by CLEANUP_PARTIAL_CLONE instead, so unlike the retry-offering
// callers, an SDK failure here is treated the same as a clean refusal rather
// than caught by isRepositoryWithTimeout — isRepository can now reject.
export async function deleteScratchClone(
  candidate: unknown,
  isRepository: (repoPath: string) => Promise<boolean>
): Promise<RepositoryActionResult> {
  if (typeof candidate !== "string" || !isScratchClonePath(candidate)) {
    return { ok: false, reason: "not-registered" };
  }
  const isRepo = await isRepository(candidate).catch(() => false);
  if (!isRepo) {
    return { ok: false, reason: "not-a-repository" };
  }
  await rm(candidate, { recursive: true, force: true });
  delete mintedScratchPaths[candidate];
  return { ok: true };
}
