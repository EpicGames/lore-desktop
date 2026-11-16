// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Scans cancel by store commandId rather than through loreReadCancellation:
// repositoriesSlice publishes the id when the scan starts, so a trigger can stop
// a scan it never dispatched — including one whose dispatching component has
// unmounted. Cancelling kills the scan's dedicated worker, which rejects the
// invoke as cancelled; awaitLoreInvoke turns that into an AbortError, so the
// scan settles back to a retryable state with no failure banner.
//
// Worth cancelling at all because a scan runs for minutes on a large repository
// and holds its status queue key throughout, so the next repository's status
// reads queue behind the one being left.

export interface ScannableRepository {
  repositoryPath: string;
  scanCommandId?: string;
}

export function cancelRepositoryScans(
  repositories: Record<string, ScannableRepository | undefined>,
  shouldCancel: (repository: ScannableRepository) => boolean
): void {
  for (const repository of Object.values(repositories)) {
    if (!repository?.scanCommandId) continue;
    if (!shouldCancel(repository)) continue;
    window.api.loreCancel(repository.scanCommandId);
  }
}
