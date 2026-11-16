// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { loreRevisionHistory } from "../actions/loreRevisionHistory";

// Guards pruneStaleBranchRevisions: a cancelled or failed fetch never
// re-confirmed the branch's revisions, so pruning after it would mass-delete
// entries that are merely unrefreshed. Partial failure is the dangerous case —
// the surviving source's fresh set is non-empty, so the slice's empty-set bail
// doesn't help. Stale marks are harmless; the next completed fetch prunes them.
//
// Dispatch promises resolve with the final action: cancellation and failure
// both arrive as a fulfilled promise carrying a rejected action.
export function anyRevisionFetchUnconfirmed(
  results: PromiseSettledResult<unknown>[]
): boolean {
  return results.some(
    (result) =>
      result.status === "rejected" ||
      loreRevisionHistory.rejected.match(result.value)
  );
}
