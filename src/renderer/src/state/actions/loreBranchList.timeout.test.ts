// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Runs against the real loreQueue and branchesSlice: the timeout must read as a
// failure (banner), a deliberate cancel as supersession, and neither may let
// the abandoned stream's late events back into the list.

import { LoreBranchLocation, LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { configureStore } from "@reduxjs/toolkit";
import { cancelReads } from "@renderer/utils/loreReadCancellation";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  loreBranchList,
  REMOTE_BRANCH_LIST_TIMEOUT_MS,
} from "./loreBranchList";
import branchesReducer, { loreBranchListBegin } from "../slices/branchesSlice";

const invokes: string[] = [];

vi.mock("@renderer/utils/awaitLoreInvoke", () => ({
  awaitLoreInvoke: (opts: {
    args: { commandId: string };
    signal?: AbortSignal;
  }) =>
    new Promise<{ status: number }>((_resolve, reject) => {
      invokes.push(opts.args.commandId);
      opts.signal?.addEventListener("abort", () => {
        const err = new Error("Aborted");
        err.name = "AbortError";
        reject(err);
      });
    }),
}));

let repoCounter = 0;

function setup(location: "local" | "remote") {
  const repositoryId = `timeout-repo-${++repoCounter}`;
  const store = configureStore({
    reducer: {
      branches: branchesReducer,
      repositories: (s = { list: {} }) => s,
    },
  });
  const list = () =>
    store.dispatch(
      loreBranchList({ repositoryId, path: `/${repositoryId}`, location })
    );
  const repo = () => store.getState().branches.list[repositoryId];
  const lateBegin = (commandId: string) =>
    store.dispatch(
      loreBranchListBegin({
        commandId,
        metadata: { repositoryId },
        event: {
          tag: LoreEventTag.BRANCH_LIST_BEGIN,
          data: { location: LoreBranchLocation.REMOTE },
        },
      } as never)
    );
  return { repositoryId, list, repo, lateBegin };
}

describe("loreBranchList remote timeout", () => {
  beforeEach(() => {
    invokes.length = 0;
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("fails a hung remote listing with a non-abort error, and drops its late events", async () => {
    const { list, repo, lateBegin } = setup("remote");
    const run = list();
    await vi.advanceTimersByTimeAsync(REMOTE_BRANCH_LIST_TIMEOUT_MS - 1);
    expect(invokes).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);

    const action = await run;
    expect(loreBranchList.rejected.match(action)).toBe(true);
    const error = (action as ReturnType<typeof loreBranchList.rejected>).error;
    expect(error.name).not.toBe("AbortError");
    expect(repo().listStatus?.remote.error?.message).toMatch(/timed out/);
    expect(repo().listStatus?.remote.listing).toBe(false);

    lateBegin(run.requestId);
    expect(repo().activeBranchListCommandIds?.remote).toBeUndefined();
    expect(repo().listStatus?.remote.listing).toBe(false);
  });

  it("puts no deadline on a local listing", async () => {
    const { list } = setup("local");
    const run = list();
    let settled = false;
    void run.then(() => (settled = true));
    await vi.advanceTimersByTimeAsync(REMOTE_BRANCH_LIST_TIMEOUT_MS * 10);
    expect(settled).toBe(false);
    cancelReads("branchList");
    await run;
  });

  it("a remote listing cancelled by its queue key settles as a cancel, not a failure", async () => {
    const { repositoryId, list, repo } = setup("remote");
    const run = list();
    await vi.advanceTimersByTimeAsync(0);

    cancelReads(
      "branchList",
      (read) => read.queueKey === `branchList:remote:${repositoryId}`
    );
    const action = await run;

    expect(
      (action as ReturnType<typeof loreBranchList.rejected>).error.name
    ).toBe("AbortError");
    expect(repo().listStatus?.remote.error).toBeNull();
    await vi.advanceTimersByTimeAsync(REMOTE_BRANCH_LIST_TIMEOUT_MS);
    expect(repo().listStatus?.remote.error).toBeNull();
  });
});
