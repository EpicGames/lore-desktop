// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import path from "node:path";

import { LoreEventTag } from "@lore-vcs/sdk/types/enums";
import log from "electron-log";

import type { LoreEvent } from "@lore-vcs/sdk/types/events";

type SharedStoreUse = "yes" | "no" | "unknown";

interface SharedStoreResult {
  use: SharedStoreUse;
  storePath?: string;
}

// Structural rather than Pick<typeof lore, …> so tests can pass a fake without
// building the SDK's fluent API; the real `lore` satisfies it.
export interface SharedStoreSdk {
  sharedStoreList(
    globals: object,
    args: { includeInstances?: boolean }
  ): { asyncIter(): AsyncIterable<LoreEvent> };
}

export interface SharedStoreLookupDeps {
  sdk: SharedStoreSdk;
  log?: { warn(...a: unknown[]): void };
  correlationId?: () => string;
}

interface RootEntry {
  loadId: string;
  promise: Promise<void>;
  result?: SharedStoreResult;
}

class SharedStoreStatusError extends Error {
  readonly status: number;

  constructor(status: number) {
    super(`sharedStoreList status ${status}`);
    this.status = status;
  }
}

const comparablePath = (p: string) => {
  const resolved = path.resolve(p);
  return process.platform === "win32" ? resolved.toLowerCase() : resolved;
};

const MAX_ROOTS = 32;

export function createSharedStoreLookup(deps: SharedStoreLookupDeps) {
  const logger = deps.log ?? log;
  // Keyed by repository path, which is user-controlled.
  const entries: Record<string, RootEntry> = Object.create(null);
  // Insertion order of roots, oldest first, for eviction.
  const order: string[] = [];
  let warned = false;

  const query = async (repositoryRoot: string): Promise<SharedStoreResult> => {
    const target = comparablePath(repositoryRoot);
    let match: SharedStoreResult = { use: "no" };
    let status = 0;
    for await (const event of deps.sdk
      .sharedStoreList(
        { correlationId: deps.correlationId?.() },
        { includeInstances: true }
      )
      .asyncIter()) {
      if (event.tag === LoreEventTag.SHARED_STORE_LIST) {
        for (const store of event.data.stores ?? []) {
          const instances = store.instancePaths ?? [];
          if (instances.some((p) => comparablePath(p) === target)) {
            match = { use: "yes", storePath: store.storePath };
            break;
          }
        }
      } else if (event.tag === LoreEventTag.COMPLETE) {
        status = event.data.status;
      }
    }
    if (status !== 0) throw new SharedStoreStatusError(status);
    return match;
  };

  // Never rejects: shared-store use is a label on telemetry, not something a
  // load may fail over. SDK messages can quote paths, so only the status or
  // error class is logged.
  const run = async (repositoryRoot: string, entry: RootEntry) => {
    let result: SharedStoreResult;
    try {
      result = await query(repositoryRoot);
    } catch (e) {
      result = { use: "unknown" };
      if (!warned) {
        warned = true;
        const reason =
          e instanceof SharedStoreStatusError
            ? `status ${e.status}`
            : ((e as Error)?.name ?? "error");
        logger.warn(`[observability] shared store lookup failed: ${reason}`);
      }
    }
    entry.result = result;
  };

  return {
    refresh(repositoryRoot: string, loadId: string): Promise<void> {
      const existing = entries[repositoryRoot];
      if (existing && existing.loadId === loadId) return existing.promise;
      const entry: RootEntry = { loadId, promise: Promise.resolve() };
      if (!existing) {
        order.push(repositoryRoot);
        while (order.length > MAX_ROOTS) {
          const evicted = order.shift();
          if (evicted !== undefined) delete entries[evicted];
        }
      }
      // run() writes to this entry, not to the map, so a refresh still in
      // flight when its root is evicted settles harmlessly.
      entries[repositoryRoot] = entry;
      entry.promise = run(repositoryRoot, entry);
      return entry.promise;
    },

    useOf(root?: string): SharedStoreUse {
      if (root === undefined) return "unknown";
      return entries[root]?.result?.use ?? "unknown";
    },

    storePathOf(root?: string): string | undefined {
      if (root === undefined) return undefined;
      return entries[root]?.result?.storePath;
    },
  };
}

export type SharedStoreLookup = ReturnType<typeof createSharedStoreLookup>;
