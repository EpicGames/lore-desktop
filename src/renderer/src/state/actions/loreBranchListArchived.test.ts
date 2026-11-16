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

vi.mock("@renderer/utils/awaitLoreInvoke", () => ({
  awaitLoreInvoke: (opts: {
    args: unknown;
    onEvent?: (event: LoreEvent) => void;
  }) => {
    invokeArgsSpy(opts.args);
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

  it("returns only the archived (tombstone) entries from the stream", async () => {
    const store = makeStore();
    const result = await store
      .dispatch(
        loreBranchListArchived({ repositoryId: "repo-1", path: "/repo" })
      )
      .unwrap();
    expect(result.map((e) => e.id)).toEqual(["gone-1"]);
  });
});
