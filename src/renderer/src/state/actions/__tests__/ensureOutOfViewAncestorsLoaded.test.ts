// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from "vitest";

import { ensureOutOfViewAncestorsLoaded } from "../ensureOutOfViewAncestorsLoaded";

import type { RootState } from "../../store";

// Dedupe/ordering/the actual IPC read are covered by
// filesTreeListDirectories.test.ts and collectOutOfViewAncestorDirectories's
// own tests; here we only care what this thunk requests and with which hashId.
vi.mock("../filesTreeListDirectories", () => ({
  filesTreeListDirectories: vi.fn(
    (arg: { hashId: string; paths: string[] }) => ({
      type: "filesTree/listDirectories",
      arg,
    })
  ),
}));

beforeEach(() => {
  vi.clearAllMocks();
});

function runThunk(outOfViewPaths: readonly string[]) {
  const dispatch = vi.fn(() => Promise.resolve());
  const getState = () =>
    ({
      repositories: {
        lastLoadedRepositoryHash: "repo-1",
        list: {
          "repo-1": { statusRevision: { revisionLocal: "rev-local-1" } },
        },
      },
    }) as unknown as RootState;

  return {
    dispatch,
    result: ensureOutOfViewAncestorsLoaded({ outOfViewPaths })(
      dispatch,
      getState,
      undefined
    ),
  };
}

function requested(dispatch: ReturnType<typeof vi.fn>) {
  const matches = dispatch.mock.calls
    .map((call) => call[0])
    .filter((action) => action?.type === "filesTree/listDirectories");
  return { count: matches.length, arg: matches[0]?.arg };
}

describe("ensureOutOfViewAncestorsLoaded", () => {
  it("requests the ancestor directories for the given out-of-view paths", async () => {
    const { dispatch, result } = runThunk(["src/legacy/old.ts"]);
    await result;

    const { count, arg } = requested(dispatch);
    expect(count).toBe(1);
    expect(arg.paths).toEqual(["/", "/src", "/src/legacy"]);
    expect(arg.hashId).toBe("rev-local-1");
  });

  it("requests nothing for an empty list", async () => {
    const { dispatch, result } = runThunk([]);
    await result;

    expect(requested(dispatch).count).toBe(0);
  });

  it("only needs the root for top-level exclusions", async () => {
    const { dispatch, result } = runThunk(["Content", "assets"]);
    await result;

    expect(requested(dispatch).arg.paths).toEqual(["/"]);
  });
});
