// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Module-level registry that tracks the latest pending save promise per
// file path.  This allows `markFileAsResolved` (and any other consumer)
// to await the completion of a debounced Monaco save before reading the
// file back from disk, eliminating the race condition where a read could
// return stale content because the preceding write hasn't landed yet.

const pendingSaves: Record<string, Promise<void>> = {};

// Register a save promise for the given file path.  Only the most
// recent promise is kept - earlier unfinished saves are superseded.
export function setPendingSave(filePath: string, promise: Promise<void>): void {
  // Wrap so the stored promise always resolves (never rejects) - callers
  // of awaitPendingSave only care about *completion*, not success/failure.
  const stored = promise.then(
    () => {},
    () => {}
  );

  pendingSaves[filePath] = stored;

  stored.finally(() => {
    // Auto-clean once the promise settles, but only if it's still the
    // registered one (a newer save may have replaced it in the meantime).
    if (pendingSaves[filePath] === stored) {
      delete pendingSaves[filePath];
    }
  });
}

// Return a promise that resolves once any pending save for `filePath`
// has completed (or immediately if there is none).
export function awaitPendingSave(filePath: string): Promise<void> {
  return pendingSaves[filePath] ?? Promise.resolve();
}
