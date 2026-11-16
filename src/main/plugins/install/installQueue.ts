// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Serial queue ensures lifecycle operations never interleave; one `retire`
// must not land in another's mount/teardown of the same folder.

// Tail never rejects so a failure does not poison the queue.
let tail: Promise<unknown> = Promise.resolve();
// Bounded: the renderer is untrusted and could park unlimited invokes behind
// one operation that never settles. 8 is far above any legitimate burst.
const MAX_PENDING_OPERATIONS = 8;
let pendingOperations = 0;
const TOO_MANY_PENDING_OPERATIONS = "Too many pending plugin operations";

let closed = false;
const SHUTTING_DOWN = "Plugin operations are shutting down";

// Throws synchronously: the IPC wrapper turns it into an invoke rejection;
// the dev-watcher reload path has no caller and must catch it itself.
export function enqueue<T>(run: () => Promise<T>): Promise<T> {
  if (closed) {
    throw new Error(SHUTTING_DOWN);
  }
  if (pendingOperations >= MAX_PENDING_OPERATIONS) {
    throw new Error(TOO_MANY_PENDING_OPERATIONS);
  }
  pendingOperations += 1;
  // Re-checked at dequeue: close() cannot cancel entries already chained
  // behind the in-flight operation, and they must not run after teardown.
  const runGuarded = () => {
    if (closed) {
      throw new Error(SHUTTING_DOWN);
    }
    return run();
  };
  const result = tail.then(runGuarded, runGuarded).finally(() => {
    pendingOperations = Math.max(0, pendingOperations - 1);
  });
  tail = result.catch(() => undefined);
  return result;
}

// Paired with drain() to wait out in-flight operation during shutdown.
export function close(): void {
  closed = true;
}

// After close() this covers the whole queue: the in-flight operation finishes
// and everything behind it refuses. Rejection handler is defensive only.
export function drain(): Promise<void> {
  return tail.then(
    () => undefined,
    () => undefined
  );
}
