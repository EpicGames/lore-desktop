// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

export type ViewScope = "full" | "partial" | "unknown";
export type SharedStoreUse = "yes" | "no" | "unknown";

export interface RepositoryContextFields {
  fileCount?: number;
  headRevision?: number;
  branchCount?: number;
}

export interface RepositoryContext extends RepositoryContextFields {
  viewScope: ViewScope;
  sharedStore: SharedStoreUse;
}

const MAX_ROOTS = 32;

export function createRepositoryContextStore() {
  // Keyed by repository path, which is user-controlled.
  const contexts: Record<string, RepositoryContext> = Object.create(null);
  // Insertion order of roots, oldest first, for eviction.
  const order: string[] = [];
  let loadedRoot: string | undefined;

  const entryFor = (root: string): RepositoryContext => {
    const existing = contexts[root];
    if (existing) return existing;
    const entry: RepositoryContext = {
      viewScope: "unknown",
      sharedStore: "unknown",
    };
    contexts[root] = entry;
    order.push(root);
    while (order.length > MAX_ROOTS) {
      const evicted = order.shift();
      if (evicted !== undefined) delete contexts[evicted];
    }
    return entry;
  };

  return {
    setLoadedRoot(root: string | undefined) {
      loadedRoot = root;
    },

    // The renderer never names a root, so its counts can only describe the
    // repository main has loaded.
    update(fields: RepositoryContextFields) {
      if (loadedRoot === undefined) return;
      const entry = entryFor(loadedRoot);
      if (fields.fileCount !== undefined) entry.fileCount = fields.fileCount;
      if (fields.headRevision !== undefined) {
        entry.headRevision = fields.headRevision;
      }
      if (fields.branchCount !== undefined) {
        entry.branchCount = fields.branchCount;
      }
    },

    setViewScope(root: string, scope: ViewScope) {
      entryFor(root).viewScope = scope;
    },

    setSharedStore(root: string, use: SharedStoreUse) {
      entryFor(root).sharedStore = use;
    },

    get(root?: string): RepositoryContext {
      const key = root ?? loadedRoot;
      const entry = key === undefined ? undefined : contexts[key];
      return entry
        ? { ...entry }
        : { viewScope: "unknown", sharedStore: "unknown" };
    },
  };
}

export type RepositoryContextStore = ReturnType<
  typeof createRepositoryContextStore
>;
