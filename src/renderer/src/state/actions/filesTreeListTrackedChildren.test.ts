// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { filesTreeListTrackedChildren } from "./filesTreeListTrackedChildren";

const loreRevisionTreeListChildrenMock = vi.fn();
const unwrapMock = vi.fn();

// Mirrors the real createAsyncThunk shape: dispatching the returned thunk
// function yields a Promise, and `.unwrap` lives on THAT promise, not on the
// thunk function itself (see applyRepositoryView.test.ts for the same
// pattern against a different wrapped thunk).
vi.mock("./loreRevisionTreeListChildren", () => ({
  loreRevisionTreeListChildren: (args: unknown) => () => {
    loreRevisionTreeListChildrenMock(args);
    const promise = Promise.resolve({
      type: "fulfilled",
    }) as Promise<unknown> & { unwrap: () => Promise<unknown> };
    promise.unwrap = unwrapMock;
    return promise;
  },
}));

const REPOSITORY_PATH = "/repos/fortnite";
const REPOSITORY_ID = "repo-1";
const REVISION = "rev-1";

const dispatch = vi.fn((thunkOrAction: unknown) => {
  if (typeof thunkOrAction === "function") {
    return (thunkOrAction as (...a: unknown[]) => unknown)(
      dispatch,
      () => undefined,
      undefined
    );
  }
  return thunkOrAction;
});

beforeEach(() => {
  loreRevisionTreeListChildrenMock.mockReset();
  unwrapMock.mockReset();
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("filesTreeListTrackedChildren", () => {
  it("forwards to loreRevisionTreeListChildren and returns its entries", async () => {
    const entries = [
      { name: "art", nodeId: 7, type: "directory" as const, size: 0 },
    ];
    unwrapMock.mockResolvedValue(entries);

    const action = await filesTreeListTrackedChildren({
      hashId: REVISION,
      repositoryPath: REPOSITORY_PATH,
      repository: REPOSITORY_ID,
      revision: REVISION,
      path: "",
      parentNodeId: 0,
    })(dispatch, () => undefined, undefined);

    expect(filesTreeListTrackedChildren.fulfilled.match(action)).toBe(true);
    if (!filesTreeListTrackedChildren.fulfilled.match(action)) return;
    expect(action.payload).toEqual(entries);
    expect(loreRevisionTreeListChildrenMock).toHaveBeenCalledWith({
      repositoryPath: REPOSITORY_PATH,
      repository: REPOSITORY_ID,
      revision: REVISION,
      parentNodeId: 0,
    });
  });

  it("carries path and hashId through in meta.arg for the slice's cache key", async () => {
    unwrapMock.mockResolvedValue([]);

    const action = await filesTreeListTrackedChildren({
      hashId: REVISION,
      repositoryPath: REPOSITORY_PATH,
      repository: REPOSITORY_ID,
      revision: REVISION,
      path: "weapons",
      parentNodeId: 5,
    })(dispatch, () => undefined, undefined);

    expect(action.meta.arg).toMatchObject({
      hashId: REVISION,
      path: "weapons",
      parentNodeId: 5,
    });
  });

  it("rejects when the wrapped thunk's unwrap rejects", async () => {
    unwrapMock.mockRejectedValue(new Error("boom"));

    const action = await filesTreeListTrackedChildren({
      hashId: REVISION,
      repositoryPath: REPOSITORY_PATH,
      repository: REPOSITORY_ID,
      revision: REVISION,
      path: "",
      parentNodeId: 0,
    })(dispatch, () => undefined, undefined);

    expect(filesTreeListTrackedChildren.rejected.match(action)).toBe(true);
  });
});
