// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { randomUUID } from "crypto";

import { LoreEventTag } from "@lore-vcs/sdk/types/enums";
import log from "electron-log";

import { cancel, runInWorker } from "../lore/loreWorkerManager";
import { displayPath } from "../utils/displayPath";

import type { InvokeArguments } from "@shared/invoke";

// Lore waits on the repository lock with no timeout, and a scan of a large
// repository is legitimately slow; past this the count is reported as unknown.
export const UNCOMMITTED_CHECK_TIMEOUT_MS = 30_000;

// Main's own count for its delete confirmation, so the warning does not depend
// on the renderer. A scan, because a non-scan read misses never-marked new
// files; it runs on the dedicated worker lane, where a timeout kills it.
// null when the count could not be read.
export async function countUncommittedChanges(
  repoPath: string
): Promise<number | null> {
  const commandId = randomUUID();
  log.info(`[scan] ${commandId} started: delete-check`);
  let count = 0;
  let timer: NodeJS.Timeout | undefined;
  const timedOut = new Promise<null>((resolve) => {
    timer = setTimeout(() => {
      log.warn(
        `Uncommitted change check timed out before delete (${displayPath(repoPath)})`
      );
      cancel(commandId);
      resolve(null);
    }, UNCOMMITTED_CHECK_TIMEOUT_MS);
  });
  const args: InvokeArguments = {
    commandId,
    loreLibCall: "repositoryStatus",
    repositoryPath: repoPath,
    loreLibArgs: { staged: true, scan: true },
  };
  const counted = runInWorker(args, (event) => {
    if (event.tag === LoreEventTag.REPOSITORY_STATUS_FILE) count++;
  }).then(
    (result) => (result.status === 0 && !result.cancelled ? count : null),
    () => null
  );
  return Promise.race([counted, timedOut]).finally(() => clearTimeout(timer));
}
