// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it, vi } from "vitest";

import { cancelClone, trackCloneCancellation } from "./cloneCancellation";

const fakeThunk = (requestId: string) => {
  let settle: () => void = () => {};
  const promise = new Promise<void>((resolve) => {
    settle = resolve;
  });
  return {
    thunk: Object.assign(promise, { requestId, abort: vi.fn() }),
    settle,
  };
};

describe("cloneCancellation", () => {
  it("aborts the tracked clone with the matching requestId only", () => {
    const first = fakeThunk("req-a");
    const second = fakeThunk("req-b");
    trackCloneCancellation(first.thunk);
    trackCloneCancellation(second.thunk);

    cancelClone("req-a");

    expect(first.thunk.abort).toHaveBeenCalledTimes(1);
    expect(second.thunk.abort).not.toHaveBeenCalled();
  });

  it("forgets a clone once it settles", async () => {
    const { thunk, settle } = fakeThunk("req-settled");
    trackCloneCancellation(thunk);

    settle();
    await thunk;
    await Promise.resolve();
    cancelClone("req-settled");

    expect(thunk.abort).not.toHaveBeenCalled();
  });

  it("ignores unknown and prototype-named ids", () => {
    expect(() => cancelClone("missing")).not.toThrow();
    expect(() => cancelClone("toString")).not.toThrow();
    expect(() => cancelClone("__proto__")).not.toThrow();
  });
});
