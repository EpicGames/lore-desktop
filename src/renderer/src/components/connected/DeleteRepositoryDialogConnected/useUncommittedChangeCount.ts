// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { logScanStart } from "@renderer/state/actions/loreRepositoryScan";
import { awaitLoreInvoke, isAbortError } from "@renderer/utils/awaitLoreInvoke";
import log from "electron-log";
import { useCallback, useEffect, useRef, useState } from "react";
import { ulid } from "ulid";

import type { LoreRepositoryStatusArgs } from "@lore-vcs/sdk/types/args";

interface CheckResult {
  repositoryPath: string;
  count: number | null;
}

export interface UncommittedChangeCount {
  isChecking: boolean;
  // null while checking, when no path is given, or when the read failed.
  count: number | null;
  // Aborts the read now, rather than on the next render's effect cleanup.
  cancel: () => void;
}

// Persisted statusFiles are stripped and a non-scan read misses never-marked
// new files, so a repo that isn't open needs a fresh scan to be trusted.
const STATUS_ARGS: LoreRepositoryStatusArgs = { staged: true, scan: true };

// Lore waits on the repository lock with no timeout, so a long operation
// holding it would otherwise leave the dialog checking indefinitely.
export const CHECK_TIMEOUT_MS = 30_000;

export function useUncommittedChangeCount(
  repositoryPath: string | null
): UncommittedChangeCount {
  const [result, setResult] = useState<CheckResult | null>(null);
  const controllerRef = useRef<AbortController | null>(null);

  const cancel = useCallback(() => {
    controllerRef.current?.abort();
  }, []);

  useEffect(() => {
    if (!repositoryPath) return;

    const controller = new AbortController();
    controllerRef.current = controller;
    let count = 0;
    const timer = setTimeout(() => {
      log.warn("Uncommitted change check timed out before delete", {
        repositoryPath,
      });
      setResult({ repositoryPath, count: null });
      controller.abort();
    }, CHECK_TIMEOUT_MS);

    const commandId = ulid();
    logScanStart(commandId, "delete-check");
    awaitLoreInvoke<LoreRepositoryStatusArgs>({
      signal: controller.signal,
      // The reply can overtake the streamed file events; COMPLETE cannot, so
      // resolving on it publishes the full count.
      resolveOnComplete: true,
      args: {
        commandId,
        loreLibCall: "repositoryStatus",
        repositoryPath,
        loreLibArgs: STATUS_ARGS,
      },
      onEvent: (event) => {
        if (event.tag === LoreEventTag.REPOSITORY_STATUS_FILE) count++;
      },
    })
      .finally(() => clearTimeout(timer))
      .then(() => {
        if (controller.signal.aborted) return;
        setResult({ repositoryPath, count });
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted || isAbortError(err)) return;
        log.warn("Uncommitted change check failed before delete", {
          repositoryPath,
          err,
        });
        setResult({ repositoryPath, count: null });
      });

    return () => {
      clearTimeout(timer);
      controller.abort();
      if (controllerRef.current === controller) controllerRef.current = null;
      // Reopening the dialog for the same path must not show the last count.
      setResult(null);
    };
  }, [repositoryPath]);

  if (!repositoryPath) return { isChecking: false, count: null, cancel };
  if (result?.repositoryPath !== repositoryPath) {
    return { isChecking: true, count: null, cancel };
  }
  return { isChecking: false, count: result.count, cancel };
}
