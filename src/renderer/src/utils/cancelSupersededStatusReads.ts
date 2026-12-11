// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { isSoleAwaiter } from "./loreQueue";
import { cancelReads, isSameRepositoryPath } from "./loreReadCancellation";

// Cancels this repository's in-flight status reads a newer load supersedes.
// loreLoadRepository's latestRequestId guard discards their results anyway
// (215-271 ms each), while they hold a loreQueue slot the winner's read then
// waits behind.
//
// Two exclusions keep it safe:
//   same key    the run the superseding load is about to join, not a loser;
//               cancelling would only force an identical restart.
//   shared run  identical statusArgs are also requested by the fs and metadata
//               watchers, which this load does not supersede.
export function cancelSupersededStatusReads(
  repositoryPath: string,
  newStatusKey: string
): void {
  cancelReads(
    "repositoryStatus",
    (read) =>
      isSameRepositoryPath(read.repositoryPath, repositoryPath) &&
      read.queueKey !== newStatusKey &&
      // A read without a queue key never proves it is the sole awaiter.
      read.queueKey !== undefined &&
      isSoleAwaiter(read.queueKey),
    "superseded"
  );
}
