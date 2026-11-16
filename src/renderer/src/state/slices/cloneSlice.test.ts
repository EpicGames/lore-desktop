// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import reducer, { initialState } from "./cloneSlice";
import { loreRepositoryClone } from "../actions/loreRepositoryClone";

const arg = {
  repositoryName: "org/my-repo",
  repositoryUrl: "lores://server/org/my-repo",
  serverUrl: "lores://server",
  localPath: "/repos/my-repo",
  showProgress: true,
};

const pending = (requestId: string, overrides: Partial<typeof arg> = {}) =>
  loreRepositoryClone.pending(requestId, { ...arg, ...overrides });

describe("cloneSlice in-flight clones", () => {
  it("tracks a clone from pending until it settles", () => {
    const started = reducer(initialState, pending("req-1"));
    expect(started.inFlight).toEqual({
      "req-1": {
        repositoryName: "org/my-repo",
        repositoryUrl: "lores://server/org/my-repo",
        serverUrl: "lores://server",
        localPath: "/repos/my-repo",
      },
    });

    const done = reducer(
      started,
      loreRepositoryClone.fulfilled(undefined, "req-1", arg)
    );
    expect(done.inFlight).toEqual({});
  });

  it("drops a failed clone so it can be retried", () => {
    const started = reducer(initialState, pending("req-1"));

    const failed = reducer(
      started,
      loreRepositoryClone.rejected(new Error("boom"), "req-1", arg)
    );

    expect(failed.inFlight).toEqual({});
  });

  it("settles only the clone that finished", () => {
    const both = reducer(
      reducer(initialState, pending("req-1")),
      pending("req-2", {
        repositoryUrl: "lores://server/other",
        localPath: "/repos/other",
      })
    );

    const afterFirst = reducer(
      both,
      loreRepositoryClone.fulfilled(undefined, "req-1", arg)
    );

    expect(Object.keys(afterFirst.inFlight)).toEqual(["req-2"]);
  });

  it("names an unnamed clone after its folder", () => {
    const state = reducer(
      initialState,
      pending("req-1", {
        repositoryName: undefined,
        localPath: "C:\\repos\\my-repo",
      })
    );

    expect(state.inFlight["req-1"].repositoryName).toBe("my-repo");
  });
});
