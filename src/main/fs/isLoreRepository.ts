// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { lore } from "@lore-vcs/sdk";
import { LoreEventTag } from "@lore-vcs/sdk/types/enums";

// Asks the SDK rather than checking for `.lore`/`.urc` on disk, which a
// renderer-chosen folder could spoof. revisionOnly: only the resolve result
// matters here, not a diff, so this stays cheap on every call.
// A thrown SDK/iterator failure is not caught here: isRepositoryWithTimeout
// (the one real caller, via checkRepositoryRoot) treats a rejection as
// inconclusive and worth retrying, distinct from a clean "not a repository".
// Swallowing it to false here would collapse that distinction before it ever
// reached that check.
export async function isLoreRepository(repoPath: string): Promise<boolean> {
  let completeStatus: number | undefined;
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
  return completeStatus === 0;
}
