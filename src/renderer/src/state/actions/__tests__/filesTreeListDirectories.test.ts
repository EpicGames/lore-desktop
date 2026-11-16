// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from "vitest";

import { filesTreeListDirectories } from "../filesTreeListDirectories";

const getRepositoryFs = vi.fn(() => Promise.resolve([]));

beforeEach(() => {
  vi.clearAllMocks();
  getRepositoryFs.mockImplementation(() => Promise.resolve([]));
  (window as unknown as { api: unknown }).api = { getRepositoryFs };
});

function runThunk(paths: string[]) {
  const dispatch = vi.fn();
  return {
    dispatch,
    result: filesTreeListDirectories({ hashId: "rev-1", paths })(
      dispatch,
      () => ({}),
      undefined
    ),
  };
}

// The single bulk action the thunk is expected to commit.
function listingAction(dispatch: ReturnType<typeof vi.fn>) {
  const matches = dispatch.mock.calls
    .map((call) => call[0])
    .filter((action) => action?.type === "filesTreeSlice/setDirectoryListings");
  return { count: matches.length, action: matches[0] };
}

const paths = (dispatch: ReturnType<typeof vi.fn>) =>
  listingAction(dispatch).action.payload.listings.map(
    (l: { path: string }) => l.path
  );

describe("filesTreeListDirectories", () => {
  // One dispatch per directory invalidates the expensive file-tree selector
  // each time, so everything must land in a single mutation.
  it("commits every listing in exactly one dispatch", async () => {
    const dirs: string[] = [];
    for (let i = 1; i <= 300; i++) dirs.push(`/root/d${i}`);

    const { dispatch, result } = runThunk(["/root", ...dirs]);
    await result;

    const { count, action } = listingAction(dispatch);
    expect(count).toBe(1);
    expect(action.payload.listings).toHaveLength(301);
    expect(action.payload.hashId).toBe("rev-1");
    expect(getRepositoryFs).toHaveBeenCalledTimes(301);
  });

  // The reducer resolves a listing by walking down from the revision root, so
  // a child arriving before its parent is silently dropped.
  it("orders listings parents-before-children", async () => {
    const { dispatch, result } = runThunk(["/a/b/c", "/a", "/a/b"]);
    await result;

    expect(paths(dispatch)).toEqual(["/a", "/a/b", "/a/b/c"]);
  });

  it("puts the repository root first", async () => {
    const { dispatch, result } = runThunk(["/a/b", "/", "/a"]);
    await result;

    expect(paths(dispatch)).toEqual(["/", "/a", "/a/b"]);
  });

  it("dedupes and normalizes paths", async () => {
    const { dispatch, result } = runThunk(["/a", "a", "/a/", "//a"]);
    await result;

    expect(paths(dispatch)).toEqual(["/a"]);
    expect(getRepositoryFs).toHaveBeenCalledTimes(1);
  });

  it("pairs each listing with the nodes returned for that directory", async () => {
    getRepositoryFs.mockImplementation((_level: unknown, path: unknown) =>
      Promise.resolve([{ relativePath: `${path}/child` }] as never)
    );

    const { dispatch, result } = runThunk(["/a", "/a/b"]);
    await result;

    expect(listingAction(dispatch).action.payload.listings).toEqual([
      { path: "/a", nodes: [{ relativePath: "/a/child" }] },
      { path: "/a/b", nodes: [{ relativePath: "/a/b/child" }] },
    ]);
  });

  it("dispatches nothing for an empty path list", async () => {
    const { dispatch, result } = runThunk([]);
    await result;

    expect(listingAction(dispatch).count).toBe(0);
    expect(getRepositoryFs).not.toHaveBeenCalled();
  });

  // A directory can legitimately vanish between a watcher event and this read,
  // so one failure must not discard the rest of the batch. The old
  // per-directory dispatches failed independently; this preserves that.
  it("commits the successful listings when one fails", async () => {
    getRepositoryFs.mockImplementation(
      (_level: unknown, path: unknown) =>
        (path === "/a/b"
          ? Promise.reject(new Error("gone"))
          : Promise.resolve([])) as never
    );
    vi.spyOn(console, "warn").mockImplementation(() => {});

    const { dispatch, result } = runThunk(["/a", "/a/b", "/a/c"]);
    await result;

    expect(paths(dispatch)).toEqual(["/a", "/a/c"]);
  });

  // Committing the survivors is not the same as a complete load. The submit
  // flow stages and commits against this tree, so it has to be able to tell
  // the two apart — reporting the gap is the only way it can.
  it("reports the directories that failed instead of hiding them", async () => {
    getRepositoryFs.mockImplementation(
      (_level: unknown, path: unknown) =>
        (path === "/a/b"
          ? Promise.reject(new Error("gone"))
          : Promise.resolve([])) as never
    );
    vi.spyOn(console, "warn").mockImplementation(() => {});

    const { result } = runThunk(["/a", "/a/b", "/a/c"]);
    const action = await result;

    expect(action.type).toBe("filesTree/listDirectories/fulfilled");
    expect(action.payload).toEqual({ failedPaths: ["/a/b"] });
  });

  it("reports no failures on a complete load", async () => {
    const { result } = runThunk(["/a", "/a/b"]);
    const action = await result;

    expect(action.payload).toEqual({ failedPaths: [] });
  });

  // Total failure means something is actually broken; presenting it as an empty
  // tree would hide that.
  it("rejects and commits nothing when every listing fails", async () => {
    getRepositoryFs.mockImplementation(
      () => Promise.reject(new Error("gone")) as never
    );

    const { dispatch, result } = runThunk(["/a", "/b"]);
    const action = await result;

    expect(action.type).toBe("filesTree/listDirectories/rejected");
    expect(listingAction(dispatch).count).toBe(0);
  });
});
