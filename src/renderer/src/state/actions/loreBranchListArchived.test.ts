// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { configureStore } from "@reduxjs/toolkit";
import { afterEach, describe, expect, it, vi } from "vitest";

import { loreBranchListArchived } from "./loreBranchListArchived";

import type { LoreEvent } from "@lore-vcs/sdk/types/events";

// Capture invoke args and drive a synthetic stream to assert the probe carries
// no metadata and returns only archived entries.
const invokeArgsSpy = vi.fn();
const resolveOnCompleteSpy = vi.fn();
let holdInvoke: Promise<void> | null = null;

vi.mock("@renderer/utils/awaitLoreInvoke", () => ({
  awaitLoreInvoke: (opts: {
    args: unknown;
    onEvent?: (event: LoreEvent) => void;
    resolveOnComplete?: boolean;
  }) => {
    invokeArgsSpy(opts.args);
    resolveOnCompleteSpy(opts.resolveOnComplete);
    if (holdInvoke) return holdInvoke.then(() => ({ status: 0 }));
    const emit = (data: unknown) =>
      opts.onEvent?.({
        tag: LoreEventTag.BRANCH_LIST_ENTRY,
        data,
      } as unknown as LoreEvent);
    emit({ id: "live-1", name: "main", archived: false });
    emit({ id: "gone-1", name: "old-feature", archived: true });
    return Promise.resolve({ status: 0 });
  },
}));

function makeStore() {
  return configureStore({ reducer: { noop: (s = {}) => s } });
}

describe("loreBranchListArchived", () => {
  afterEach(() => {
    invokeArgsSpy.mockClear();
    resolveOnCompleteSpy.mockClear();
    holdInvoke = null;
  });

  it("invokes branchList with archived:true and NO metadata", async () => {
    const store = makeStore();
    await store.dispatch(
      loreBranchListArchived({ repositoryId: "repo-1", path: "/repo" })
    );

    const args = invokeArgsSpy.mock.calls[0][0] as Record<string, unknown>;
    expect(args.loreLibCall).toBe("branchList");
    expect(args.loreLibArgs).toEqual({ archived: true });
    expect(args.repositoryPath).toBe("/repo");
    // No metadata → loreMiddleware skips folding → no slice churn / loop.
    expect("metadata" in args).toBe(false);
  });

  it("resolves on COMPLETE so streamed entries are not lost to the invoke reply race", async () => {
    const store = makeStore();
    await store.dispatch(
      loreBranchListArchived({
        repositoryId: "repo-1",
        path: "/repo",
        force: true,
      })
    );
    expect(resolveOnCompleteSpy).toHaveBeenCalledWith(true);
  });

  it("archived listing uses local scope", async () => {
    const store = makeStore();
    await store.dispatch(
      loreBranchListArchived({
        repositoryId: "repo-1",
        path: "/repo",
        force: true,
      })
    );

    const args = invokeArgsSpy.mock.calls[0][0] as Record<string, unknown>;
    expect(args.loreGlobalArgs).toEqual({ local: true, remote: false });
  });

  it("returns only the archived (tombstone) entries from the stream", async () => {
    const store = makeStore();
    const result = await store
      .dispatch(
        loreBranchListArchived({ repositoryId: "repo-1", path: "/repo" })
      )
      .unwrap();
    expect(result.map((e) => e.id)).toEqual(["gone-1"]);
  });

  it("shares one run between overlapping calls for the same repository", async () => {
    let release!: () => void;
    holdInvoke = new Promise((resolve) => {
      release = resolve;
    });
    const store = makeStore();
    const first = store.dispatch(
      loreBranchListArchived({ repositoryId: "repo-shared", path: "/shared" })
    );
    const second = store.dispatch(
      loreBranchListArchived({ repositoryId: "repo-shared", path: "/shared" })
    );
    await Promise.resolve();
    await Promise.resolve();
    release();
    await Promise.all([first, second]);

    expect(invokeArgsSpy).toHaveBeenCalledTimes(1);
  });

  it("reads again when forced, even with a fresh cached result", async () => {
    const store = makeStore();
    const arg = { repositoryId: "repo-forced", path: "/forced" };
    await store.dispatch(loreBranchListArchived(arg));
    await store.dispatch(loreBranchListArchived(arg));
    expect(invokeArgsSpy).toHaveBeenCalledTimes(1);

    await store.dispatch(loreBranchListArchived({ ...arg, force: true }));
    expect(invokeArgsSpy).toHaveBeenCalledTimes(2);
  });

  it("waits for a running read, then reads again when forced", async () => {
    let release!: () => void;
    holdInvoke = new Promise((resolve) => {
      release = resolve;
    });
    const store = makeStore();
    const arg = { repositoryId: "repo-in-flight", path: "/in-flight" };
    const first = store.dispatch(loreBranchListArchived(arg));
    await Promise.resolve();
    await Promise.resolve();
    const forced = store.dispatch(
      loreBranchListArchived({ ...arg, force: true })
    );
    await Promise.resolve();
    await Promise.resolve();
    expect(invokeArgsSpy).toHaveBeenCalledTimes(1);

    release();
    await Promise.all([first, forced]);
    expect(invokeArgsSpy).toHaveBeenCalledTimes(2);
  });
});
