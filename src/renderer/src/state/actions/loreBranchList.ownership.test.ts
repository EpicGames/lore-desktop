// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Runs against the real loreQueue: only a call the queue actually runs may take
// ownership of a location, or a deduped or cached call would hide the live stream.

import { configureStore } from "@reduxjs/toolkit";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { loreBranchList, loreBranchListStarted } from "./loreBranchList";
import branchesReducer from "../slices/branchesSlice";

import type { UnknownAction } from "@reduxjs/toolkit";

const invokes: Array<{ commandId: string; resolve: () => void }> = [];

vi.mock("@renderer/utils/awaitLoreInvoke", () => ({
  awaitLoreInvoke: (opts: { args: { commandId: string } }) =>
    new Promise<{ status: number }>((resolve) => {
      invokes.push({
        commandId: opts.args.commandId,
        resolve: () => resolve({ status: 0 }),
      });
    }),
}));

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

let repoCounter = 0;

function setup() {
  const repositoryId = `ownership-repo-${++repoCounter}`;
  const started: string[] = [];
  const store = configureStore({
    reducer: {
      branches: branchesReducer,
      repositories: (s = { list: {} }) => s,
    },
    middleware: (getDefault) =>
      getDefault().concat(() => (next) => (action) => {
        if (loreBranchListStarted.match(action as UnknownAction)) {
          started.push(
            (action as ReturnType<typeof loreBranchListStarted>).payload
              .commandId
          );
        }
        return next(action);
      }),
  });
  const list = (force = false) =>
    store.dispatch(
      loreBranchList({
        repositoryId,
        path: `/${repositoryId}`,
        location: "local",
        force,
      })
    );
  const owner = () =>
    store.getState().branches.list[repositoryId]?.branchListCommandIds?.local;
  return { started, list, owner };
}

describe("loreBranchList ownership", () => {
  beforeEach(() => {
    invokes.length = 0;
  });

  it("a call deduped onto the in-flight one does not take ownership", async () => {
    const { started, list, owner } = setup();

    const first = list();
    await flush();
    const joiner = list();
    await flush();

    expect(started).toEqual([first.requestId]);
    expect(owner()).toBe(first.requestId);

    invokes[0].resolve();
    await Promise.all([first, joiner]);
    expect(owner()).toBe(first.requestId);
  });

  it("a call served from cache does not take ownership; a forced one does", async () => {
    const { started, list, owner } = setup();

    const first = list();
    await flush();
    invokes[0].resolve();
    await first;

    await list();
    expect(started).toEqual([first.requestId]);
    expect(owner()).toBe(first.requestId);

    const forced = list(true);
    await flush();
    expect(started).toEqual([first.requestId, forced.requestId]);
    expect(owner()).toBe(forced.requestId);
    invokes[1].resolve();
    await forced;
  });
});
