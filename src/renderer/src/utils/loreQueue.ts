// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Dedup + short-lived cache for read-only lore calls. Distinct keys run in
// parallel; an identical key reuses the in-flight call, then a result cached
// within minIntervalMs. This avoids spamming expensive online reads. `force`
// bypasses both the cache and in-flight reuse.
//
// Cancellation invariant: a cancelled run rejects every awaiter of its key
// (in-flight sharers and queued dupes alike) with an AbortError. Callers
// sharing a queue key with a cancellable call must tolerate that — per-repo and
// per-branch triggers match key granularity, so all sharers are equally
// superseded. Status reads do not: the same statusArgs are requested by the
// watcher, the post-write refresh and the metadata watcher, which supersede
// independently. isSoleAwaiter lets such a trigger cancel only a run nobody
// else joined.

interface QueueItem {
  key: string;
  fn: () => Promise<unknown>;
  resolve: (value: unknown) => void;
  reject: (reason?: unknown) => void;
  // Captured at enqueue time so a queued dupe that was waiting behind an
  // in-flight run can be served that run's fresh result instead of re-invoking
  // fn(). force items opt out of this coalescing and always run their own fn().
  minIntervalMs: number;
  force: boolean;
}

interface LastResult {
  value: unknown;
  timestamp: number;
}

const queue: QueueItem[] = [];

const inFlightByKey: Record<string, Promise<unknown> | undefined> =
  Object.create(null);

// A Map for its insertion order: the oldest result is evicted once the cache
// is full. Keys include history pages and branch ids, so a session would
// otherwise keep one entry per page ever read.
const lastResultByKey = new Map<string, LastResult>();
export const MAX_CACHED_RESULTS = 500;

function cacheResult(key: string, value: unknown) {
  lastResultByKey.delete(key);
  lastResultByKey.set(key, { value, timestamp: Date.now() });
  if (lastResultByKey.size > MAX_CACHED_RESULTS) {
    const oldest = lastResultByKey.keys().next().value;
    if (oldest !== undefined) lastResultByKey.delete(oldest);
  }
}

// Callers handed an in-flight run's promise instead of starting their own.
const joinersByKey: Record<string, number | undefined> = Object.create(null);

// True when aborting `key`'s in-flight run would reject nobody but its own
// starter; queued non-force dupes count, since rejectQueuedDupes fails them
// with the run. Only valid once the caller's own item has left the queue
// (processQueue splices before invoking fn(); an external trigger asks after
// the run is already in flight) — earlier it counts itself and answers false.
// Errs towards false: a run stranded by a `force` enqueue keeps its joiners
// counted, so callers decline to cancel rather than abort a run someone
// still awaits.
export function isSoleAwaiter(key: string): boolean {
  if ((joinersByKey[key] ?? 0) > 0) return false;
  return !queue.some((item) => item.key === key && !item.force);
}

// Remove and resolve every queued non-force item sharing `key`, using the
// just-settled run's `result`. force items stay queued so they run their own
// fn(). Splices in reverse so indices stay valid while removing.
function drainQueuedDupes(key: string, result: unknown) {
  for (let i = queue.length - 1; i >= 0; i--) {
    const item = queue[i];
    if (item.key === key && !item.force) {
      queue.splice(i, 1);
      item.resolve(result);
    }
  }
}

// Reject every queued non-force item sharing `key` with the run's error, so a
// failed run doesn't leave dupes to re-invoke the same failing fn() serially.
function rejectQueuedDupes(key: string, err: unknown) {
  for (let i = queue.length - 1; i >= 0; i--) {
    const item = queue[i];
    if (item.key === key && !item.force) {
      queue.splice(i, 1);
      item.reject(err);
    }
  }
}

function processQueue() {
  // One item per key per pass; the synchronous in-flight registration below
  // keeps a same-key item queued until the running one settles.
  const seen = new Set<string>();
  const toRun: QueueItem[] = [];

  for (const item of queue) {
    if (!inFlightByKey[item.key] && !seen.has(item.key)) {
      seen.add(item.key);
      toRun.push(item);
    }
  }

  for (const item of toRun) {
    queue.splice(queue.indexOf(item), 1);

    const { key, fn, resolve, reject, minIntervalMs } = item;

    // Register the in-flight promise synchronously (before any await) so a
    // fast-settling fn() can't delete the slot before it's assigned.
    const runItem = async (): Promise<unknown> => {
      try {
        const result = await fn();
        // Only cache for callers that can actually be served from it. A
        // minIntervalMs of 0 never reads the cache, and path-scoped status reads
        // mint a fresh key per path set — storing those would grow unbounded
        // over a session for entries nothing can ever read.
        if (minIntervalMs > 0) {
          cacheResult(key, result);
        }
        resolve(result);
        // Coalesce same-tick same-key dupes that piled up behind this run:
        // drain every queued non-force item with this key and resolve it from
        // this fresh result, instead of letting the queue re-invoke fn() once
        // per dupe as it drains. Independent of minIntervalMs, so it also
        // coalesces in-flight-dedup-only call sites (minIntervalMs 0).
        drainQueuedDupes(key, result);
        return result;
      } catch (err) {
        reject(err);
        // Reject the queued dupes too — they were waiting on this same run, so
        // failing them here avoids a serial retry storm of the same failing fn.
        rejectQueuedDupes(key, err);
        throw err;
      } finally {
        // Only clear if the slot still points at this run; a force enqueue
        // may have replaced it with a newer run for the same key.
        if (inFlightByKey[key] === promise) {
          delete inFlightByKey[key];
          delete joinersByKey[key];
        }
        processQueue();
      }
    };

    const promise = runItem();
    inFlightByKey[key] = promise;

    // No-op catch so an unawaited rejected `promise` isn't flagged unhandled;
    // callers still get the rejection via reject() / awaiting `promise`.
    promise.catch(() => {});
  }
}

export function enqueueLoreCall<T>(
  key: string,
  fn: () => Promise<T>,
  options?: { minIntervalMs?: number; force?: boolean }
): Promise<T> {
  const { minIntervalMs = 0, force = false } = options ?? {};

  // Reuse an in-flight call for the same key unless force bypasses dedup.
  const inFlight = inFlightByKey[key];
  if (inFlight && !force) {
    joinersByKey[key] = (joinersByKey[key] ?? 0) + 1;
    return inFlight as Promise<T>;
  }

  // Serve a result cached within minIntervalMs unless force bypasses it.
  const last = lastResultByKey.get(key);
  if (last && !force && Date.now() - last.timestamp < minIntervalMs) {
    return Promise.resolve(last.value as T);
  }

  return new Promise<T>((resolve, reject) => {
    queue.push({
      key,
      fn: fn as () => Promise<unknown>,
      resolve: (value: unknown) => resolve(value as T),
      reject,
      minIntervalMs,
      force,
    });
    // Microtask dispatch so the first batch of distinct-key reads starts this
    // tick instead of after a macrotask timer.
    queueMicrotask(() => processQueue());
  });
}
