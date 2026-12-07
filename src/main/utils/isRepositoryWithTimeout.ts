// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import log from "electron-log";

import { displayPath } from "./displayPath";

// The SDK status read blocks on a dead network share until the OS gives up;
// bounded so a caller refuses instead of hanging. Generous because a large
// repository's status is legitimately slow.
export const REPOSITORY_CHECK_TIMEOUT_MS = 30_000;

// "inconclusive" means the SDK never gave a yes/no — a timeout or a thrown
// error — so callers that offer a retry can tell it apart from a genuine
// "not a repository".
export type RepositoryCheckOutcome =
  | "repository"
  | "not-repository"
  | "inconclusive";

export async function isRepositoryWithTimeout(
  repoPath: string,
  isRepository: (repoPath: string) => Promise<boolean>
): Promise<RepositoryCheckOutcome> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<RepositoryCheckOutcome>((resolve) => {
    timer = setTimeout(() => {
      log.warn(
        `Repository check timed out after ${REPOSITORY_CHECK_TIMEOUT_MS / 1000} s; abandoned, the status call may still be running (${displayPath(repoPath)})`
      );
      resolve("inconclusive");
    }, REPOSITORY_CHECK_TIMEOUT_MS);
  });
  return Promise.race([
    isRepository(repoPath)
      .then(
        (result): RepositoryCheckOutcome =>
          result ? "repository" : "not-repository"
      )
      .catch((error: unknown): RepositoryCheckOutcome => {
        log.warn(`Repository check failed (${displayPath(repoPath)}):`, error);
        return "inconclusive";
      }),
    timeout,
  ]).finally(() => clearTimeout(timer));
}
