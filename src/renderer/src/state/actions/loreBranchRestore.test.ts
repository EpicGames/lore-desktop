// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { afterEach, describe, expect, it, vi } from "vitest";

import { loreBranchRestore } from "./loreBranchRestore";

import type { RootState } from "../store";
import type { LoreBranchListEntryEventData } from "@lore-vcs/sdk/types/events";

const loreBranchCreateMock = vi.fn();

vi.mock("./loreBranchCreate", () => ({
  loreBranchCreate: (args: unknown) => loreBranchCreateMock(args),
}));

const REPO_ID = "repo-1";

function stateWith(
  tombstones: Record<string, Partial<LoreBranchListEntryEventData>>
): () => RootState {
  return () =>
    ({
      archivedBranches: { list: { [REPO_ID]: tombstones } },
    }) as unknown as RootState;
}

function run(getState: () => RootState, branchId: string) {
  const unwrap = vi.fn().mockResolvedValue(undefined);
  const dispatch = vi.fn(() => ({ unwrap }));
  return loreBranchRestore({
    repositoryId: REPO_ID,
    repositoryPath: "/repo",
    branchId,
  })(dispatch, getState, undefined);
}

afterEach(() => {
  vi.clearAllMocks();
});

describe("loreBranchRestore", () => {
  it("re-creates the archived branch under its name and id", async () => {
    const result = await run(
      stateWith({ b1: { id: "b1", name: "feature/x" } }),
      "b1"
    );

    expect(result.type).toBe(loreBranchRestore.fulfilled.type);
    expect(loreBranchCreateMock).toHaveBeenCalledWith({
      repositoryId: REPO_ID,
      repositoryPath: "/repo",
      branch: "feature/x",
      id: "b1",
    });
  });

  // The plugin-facing archivedBranches projection drops personal branches;
  // restore must not depend on it or revealed personal lanes can't restore.
  it("restores a personal branch", async () => {
    await run(
      stateWith({ p1: { id: "p1", name: "alice/p1", category: "personal" } }),
      "p1"
    );

    expect(loreBranchCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({ branch: "alice/p1", id: "p1" })
    );
  });

  it("rejects when no tombstone matches the id", async () => {
    const result = await run(stateWith({}), "missing");

    expect(result.type).toBe(loreBranchRestore.rejected.type);
    expect(loreBranchCreateMock).not.toHaveBeenCalled();
  });

  it("does not resolve prototype keys as tombstones", async () => {
    const result = await run(stateWith({}), "toString");

    expect(result.type).toBe(loreBranchRestore.rejected.type);
  });
});
