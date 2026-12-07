// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { configureStore } from "@reduxjs/toolkit";
import { hashRepositoryPath } from "@renderer/utils/hashRepositoryPath";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { loreBranchInfoLookup } from "./loreBranchInfoLookup";
import branchesReducer from "../slices/branchesSlice";

import type { LoreEvent } from "@lore-vcs/sdk/types/events";

const invokeSpy = vi.fn();
let infoEvent: Record<string, unknown> | null;
const failNext = { value: false };

vi.mock("@renderer/utils/awaitLoreInvoke", () => ({
  awaitLoreInvoke: (opts: {
    args: unknown;
    resolveOnComplete?: boolean;
    onEvent: (event: LoreEvent) => void;
  }) => {
    invokeSpy(opts.args, opts.resolveOnComplete);
    if (failNext.value) {
      failNext.value = false;
      return Promise.reject(new Error("offline"));
    }
    if (infoEvent) {
      opts.onEvent({ tag: LoreEventTag.BRANCH_INFO, data: infoEvent } as never);
    }
    return Promise.resolve({ status: 0 });
  },
}));

vi.mock("@renderer/utils/loreQueue", () => ({
  enqueueLoreCall: (key: string, fn: () => Promise<unknown>) => fn(),
}));

const makeStore = (localOnlyPath?: string) =>
  configureStore({
    reducer: {
      branches: branchesReducer,
      repositories: (
        s = {
          list: localOnlyPath
            ? { [hashRepositoryPath(localOnlyPath)]: { isLocalOnly: true } }
            : {},
        }
      ) => s,
    },
    middleware: (getDefault) => getDefault({ serializableCheck: false }),
  });

const info = { id: "b-src", name: "feature/src", latest: "rev-9" };

describe("loreBranchInfoLookup", () => {
  beforeEach(() => {
    invokeSpy.mockReset();
    infoEvent = info;
  });

  it("calls branchInfo with the branch, resolving on complete", async () => {
    const store = makeStore();

    const result = await store.dispatch(
      loreBranchInfoLookup({ repositoryId: "r1", path: "/r", branch: "b-src" })
    );

    expect(result.payload).toEqual(info);
    expect(invokeSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        loreLibCall: "branchInfo",
        loreLibArgs: { branch: "b-src" },
        loreGlobalArgs: undefined,
      }),
      true
    );
  });

  it("goes offline for a local-only repository", async () => {
    const store = makeStore("/r");

    await store.dispatch(
      loreBranchInfoLookup({ repositoryId: "r1", path: "/r", branch: "b-src" })
    );

    expect(invokeSpy.mock.calls[0][0].loreGlobalArgs).toEqual({
      offline: true,
    });
  });

  it("stores the result under id and name", async () => {
    const store = makeStore();

    await store.dispatch(
      loreBranchInfoLookup({ repositoryId: "r1", path: "/r", branch: "b-src" })
    );

    const lookedUp = store.getState().branches.lookedUp?.r1;
    expect(lookedUp?.["b-src"]).toEqual(info);
    expect(lookedUp?.["feature/src"]).toEqual(info);
  });

  it("lookup runs once per id, even after a miss", async () => {
    infoEvent = null;
    const store = makeStore();
    const lookup = () =>
      store.dispatch(
        loreBranchInfoLookup({
          repositoryId: "r1",
          path: "/r",
          branch: "b-gone",
        })
      );

    await lookup();
    await lookup();

    expect(invokeSpy).toHaveBeenCalledTimes(1);
    expect(store.getState().branches.lookedUp?.r1["b-gone"]).toBeNull();
  });
});

describe("loreBranchInfoLookup failure", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("retries a failed lookup only after 60 s", async () => {
    vi.useFakeTimers();
    infoEvent = null;
    invokeSpy.mockReset();
    const store = makeStore();
    const lookup = () =>
      store.dispatch(
        loreBranchInfoLookup({ repositoryId: "r1", path: "/r", branch: "b-x" })
      );
    failNext.value = true;

    await lookup();
    await lookup();
    expect(invokeSpy).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(60_000);
    await lookup();
    expect(invokeSpy).toHaveBeenCalledTimes(2);
  });
});
