// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { lore } from "@lore-vcs/sdk";
import { LoreEventTag } from "@lore-vcs/sdk/types/enums";

// Asks the SDK rather than checking for `.lore`/`.urc` on disk, which a
// renderer-chosen folder could spoof. revisionOnly: only the resolve result
// matters here, not a diff, so this stays cheap on every call.
export async function isLoreRepository(repoPath: string): Promise<boolean> {
  let completeStatus: number | undefined;
  try {
    const iter = lore
      .repositoryStatus(
        { repositoryPath: repoPath },
        { staged: false, revisionOnly: true }
      )
      .asyncIter();
    for await (const event of iter) {
      if (event.tag === LoreEventTag.COMPLETE) {
        completeStatus = event.data.status;
      }
    }
  } catch {
    return false;
  }
  return completeStatus === 0;
}
