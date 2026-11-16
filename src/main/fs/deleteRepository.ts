// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { rm } from "fs/promises";

import { hashRepositoryPath } from "@shared/hashRepositoryPath";
import log from "electron-log";

import {
  findKnownRepository,
  forgetKnownRepository,
} from "./repositoryRegistry";
import { removeRecentProject } from "../database/database";
import { displayPath } from "../utils/displayPath";

import type { RepositoryActionResult } from "@shared/fs";

// The SDK status read below blocks on a dead network share until the OS gives
// up, which would leave the renderer's delete pending; bounded so it refuses
// instead. Generous because a large repository's status is legitimately slow.
export const REPOSITORY_CHECK_TIMEOUT_MS = 30_000;

async function isRepositoryWithin(
  repoPath: string,
  isRepository: (repoPath: string) => Promise<boolean>
): Promise<boolean> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => {
      log.warn(
        `Repository check timed out after ${REPOSITORY_CHECK_TIMEOUT_MS / 1000} s; abandoned (the status call may still be running), not deleting (${displayPath(repoPath)})`
      );
      resolve(false);
    }, REPOSITORY_CHECK_TIMEOUT_MS);
  });
  return Promise.race([
    isRepository(repoPath).catch(() => false),
    timeout,
  ]).finally(() => clearTimeout(timer));
}

// The registry decides WHICH path; the SDK check still decides whether it is a
// repository now, because a registered path can since hold unrelated data and
// this is a recursive delete.
export async function deleteRepository(
  key: unknown,
  isRepository: (repoPath: string) => Promise<boolean>
): Promise<RepositoryActionResult> {
  const repoPath = findKnownRepository(key);
  if (!repoPath) {
    log.warn("Refused to delete: not a known repository");
    return { ok: false, reason: "not-registered" };
  }
  if (!(await isRepositoryWithin(repoPath, isRepository))) {
    log.warn(
      `Refused to delete: not a valid repository (${displayPath(repoPath)})`
    );
    return { ok: false, reason: "not-a-repository" };
  }
  await rm(repoPath, { recursive: true, force: true });
  // The folder is gone, so the delete succeeded: reporting otherwise would
  // leave the renderer listing it. Stale bookkeeping is only logged.
  // A confirmed legacy entry is filed under two keys (repositoryRegistry.ts).
  bestEffort("drop the registry row", () =>
    forgetKnownRepository(key as string)
  );
  const canonicalKey = hashRepositoryPath(repoPath);
  if (canonicalKey !== key) {
    bestEffort("drop the canonical registry row", () =>
      forgetKnownRepository(canonicalKey)
    );
  }
  bestEffort("drop the recent-projects entry", () =>
    removeRecentProject(repoPath)
  );
  return { ok: true };
}

function bestEffort(what: string, step: () => void): void {
  try {
    step();
  } catch (error) {
    log.error(`Deleted the repository but failed to ${what}:`, error);
  }
}
