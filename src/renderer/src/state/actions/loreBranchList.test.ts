// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// branchesSlice correlates BRANCH_LIST events and settlements by commandId, so
// the thunk pinning its commandId to the RTK requestId is load-bearing, not
// cosmetic: the metadata is what makes loreMiddleware fold the stream at all.

import { configureStore } from "@reduxjs/toolkit";
import { describe, expect, it, vi } from "vitest";

import { loreBranchList } from "./loreBranchList";

const invokeArgsSpy = vi.fn();

vi.mock("@renderer/utils/awaitLoreInvoke", () => ({
  awaitLoreInvoke: (opts: { args: unknown; resolveOnComplete?: boolean }) => {
    invokeArgsSpy(opts.args, opts.resolveOnComplete);
    return Promise.resolve({ status: 0 });
  },
}));

const makeStore = () => configureStore({ reducer: { noop: (s = {}) => s } });

describe("loreBranchList", () => {
  it("invokes branchList with the requestId as commandId and the repo metadata", async () => {
    const store = makeStore();

    const dispatched = store.dispatch(
      loreBranchList({ repositoryId: "repo-1", path: "/repo" })
    );
    await dispatched;

    const args = invokeArgsSpy.mock.calls[0][0] as Record<string, unknown>;
    expect(args.loreLibCall).toBe("branchList");
    expect(args.repositoryPath).toBe("/repo");
    expect(args.commandId).toBe(dispatched.requestId);
    expect(args.metadata).toEqual({ repositoryId: "repo-1" });
  });

  it("settles only after the stream's COMPLETE, so BRANCH_LIST_END has pruned first", async () => {
    invokeArgsSpy.mockClear();
    await makeStore().dispatch(
      loreBranchList({ repositoryId: "repo-2", path: "/repo" })
    );

    expect(invokeArgsSpy.mock.calls[0][1]).toBe(true);
  });
});
