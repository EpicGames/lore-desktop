// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createAsyncThunk } from "@reduxjs/toolkit";
import { fromOperationRef } from "@renderer/observability/operationRefs";

import { setDirectoryListings } from "../slices/filesTreeSlice";

import type { FsNode } from "@shared/fs";

// Caps how many directory listings are in flight at once.
//
// Measured on a large-repository repro (552 directories, 50k files, warm cache):
// throughput plateaus at ~8 concurrent listings and is flat from there to 256
// (220 ms vs 228 ms). Notably the plateau does *not* track the main process's
// UV_THREADPOOL_SIZE — it sits at ~8 whether the pool is 4, 16 or 64 — because
// readDirTree awaits its per-entry lstat sequentially, so a listing holds one
// pool slot at a time and the serial chain, not pool width, is the limit.
//
// So this value is headroom rather than throughput tuning. It is kept well
// above the plateau because the measurement is fs-only and excludes the
// Electron IPC round trip per listing, which raises the useful concurrency.
// What the bound actually buys is a ceiling on queued IPC traffic and
// in-flight listing memory, not speed.
const MAX_CONCURRENT_LISTINGS = 64;

export type DirectoryListingsResult = {
  // Directories whose read failed. Non-empty means the committed tree is
  // missing those subtrees, which only the caller can judge: see the failure
  // policy note on the thunk.
  failedPaths: string[];
};

function normalize(path: string): string {
  const collapsed = path.replace(/\\/g, "/").replace(/\/{2,}/g, "/");
  const withSlash = collapsed.startsWith("/") ? collapsed : `/${collapsed}`;
  return withSlash.length > 1 && withSlash.endsWith("/")
    ? withSlash.slice(0, -1)
    : withSlash;
}

function depthOf(path: string): number {
  if (path === "/") return 0;
  let count = 0;
  for (let i = 0; i < path.length; i++) {
    if (path[i] === "/") count++;
  }
  return count;
}

// Loads many directories and commits them in a single store mutation: one
// dispatch per directory invalidates the expensive file-tree selector each time.
//
// Failure policy is split, because the two callers disagree on what a missing
// directory means. A partial failure resolves with the failed paths rather than
// rejecting — a directory can vanish between a watcher event and this read, and
// aborting would discard the whole batch — so repositoryFsMiddleware can ignore
// it while the submit flow, which needs a complete tree before the user stages
// and commits against it, acts on `failedPaths`. Total failure still rejects.
export const filesTreeListDirectories = createAsyncThunk<
  DirectoryListingsResult,
  { hashId: string; paths: string[]; operation?: string }
>("filesTree/listDirectories", async (args, thunkApi) => {
  const { hashId, paths, operation: operationRef } = args;
  const operation = fromOperationRef(operationRef);
  // Shallowest first: the reducer drops a listing whose parent isn't grafted yet.
  const ordered = [...new Set(paths.map(normalize))].sort((a, b) => {
    const depth = depthOf(a) - depthOf(b);
    return depth !== 0 ? depth : a.localeCompare(b);
  });

  if (ordered.length === 0) return { failedPaths: [] };

  // A worker pool rather than fixed chunks, so one slow directory doesn't idle
  // the other slots. Results land by index to keep the shallowest-first order.
  // Unset entry = failed read.
  const results: (FsNode[] | undefined)[] = new Array(ordered.length);
  let next = 0;
  const worker = async () => {
    while (next < ordered.length) {
      const index = next++;
      try {
        const path = ordered[index];
        results[index] = await (operation
          ? operation.ipc("getRepositoryFs", () =>
              window.api.getRepositoryFs(0, path)
            )
          : window.api.getRepositoryFs(0, path));
      } catch {
        // Reported via failedPaths below.
      }
    }
  };
  // No dispatch inside the workers, so React never re-renders mid-load.
  await Promise.all(
    Array.from(
      { length: Math.min(MAX_CONCURRENT_LISTINGS, ordered.length) },
      worker
    )
  );

  const listings: { path: string; nodes: FsNode[] }[] = [];
  const failedPaths: string[] = [];
  for (let i = 0; i < ordered.length; i++) {
    const nodes = results[i];
    if (nodes) {
      listings.push({ path: ordered[i], nodes });
    } else {
      failedPaths.push(ordered[i]);
    }
  }

  // Total failure is a real error (repo unloaded, handlers gone) and must not
  // present as an empty tree.
  if (listings.length === 0) {
    throw new Error(
      `No directory listing succeeded (${failedPaths.length} failed)`
    );
  }

  if (failedPaths.length > 0) {
    console.warn(
      `[filesTree] skipped ${failedPaths.length}/${ordered.length} directory listings that failed to read`
    );
  }

  thunkApi.dispatch(setDirectoryListings({ hashId, listings }));

  return { failedPaths };
});
