// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Pre-apply check #1: scan every folder
// the new view would drop and warn about changes inside before Apply.
//
// Lore's own refusal (ref 25250) only catches a *modified tracked* file in a
// dropped folder; a *new untracked* file is silently orphaned on disk. This
// scan is the only guard for that second case.

import { LoreEventTag, LoreFileAction } from "@lore-vcs/sdk/types/enums";
import { createAsyncThunk } from "@reduxjs/toolkit";
import { awaitLoreInvoke } from "@renderer/utils/awaitLoreInvoke";
import { toRepositoryFullPath } from "@renderer/utils/toRepositoryRelativePaths";
import { ulid } from "ulid";

import { logScanStart } from "./loreRepositoryScan";

import type { LoreRepositoryStatusArgs } from "@lore-vcs/sdk/types/args";
import type { LoreRepositoryStatusFileEventData } from "@lore-vcs/sdk/types/events";

export interface RepositoryViewLocalChange {
  path: string;
  action: LoreFileAction;
}

export interface RepositoryViewCheckLocalChangesRequest {
  repositoryPath: string;
  // Repo-relative folder paths the new view would drop. Empty + scanEverything
  // means "scan the whole repository" (used when the new view starts from a
  // root `**` exclude, where "dropped folders" isn't a short, enumerable list).
  droppedFolders: string[];
  scanEverything?: boolean;
}

export const loreRepositoryViewCheckLocalChanges = createAsyncThunk<
  RepositoryViewLocalChange[],
  RepositoryViewCheckLocalChangesRequest
>(
  "lore/repositoryViewCheckLocalChanges",
  async ({ repositoryPath, droppedFolders, scanEverything }) => {
    if (droppedFolders.length === 0 && !scanEverything) return [];

    // The SDK expects absolute paths (loreRepositoryScan.ts,
    // filesTreeLoadFile.ts) — a relative string resolves against the
    // process's own cwd and fails with "invalid path". toRepositoryFullPath
    // below also normalizes a Windows repositoryPath's backslashes.
    const changes: RepositoryViewLocalChange[] = [];

    const commandId = ulid();
    logScanStart(commandId, "view-apply-check");
    await awaitLoreInvoke<LoreRepositoryStatusArgs>({
      resolveOnComplete: true,
      args: {
        commandId,
        loreLibCall: "repositoryStatus",
        repositoryPath,
        loreLibArgs: {
          scan: true,
          ...(scanEverything
            ? {}
            : {
                paths: droppedFolders.map((folder) =>
                  toRepositoryFullPath(repositoryPath, folder)
                ),
              }),
        },
      },
      onEvent: (event) => {
        if (event.tag !== LoreEventTag.REPOSITORY_STATUS_FILE) return;
        const data = event.data as LoreRepositoryStatusFileEventData;
        const hasLocalChange =
          Boolean(data.flagDirty) || data.action !== LoreFileAction.KEEP;
        if (hasLocalChange) {
          changes.push({ path: String(data.path), action: data.action });
        }
      },
      errorFallback: "Failed to check for local changes in dropped folders",
    });

    return changes;
  }
);
