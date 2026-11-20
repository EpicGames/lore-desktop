// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// branches.list is rehydrated verbatim, so its isCurrent describes the previous
// session. The status revision is re-read every load, so it cannot be stale.

import { describe, expect, it } from "vitest";

import { lastLoadedRepositorySelectedBranchSelector } from "../lastLoadedRepositorySelectedBranchSelector";

import type { RootState } from "../../store";
import type { LoreBranchListEntryEventData } from "@lore-vcs/sdk/types/events";

const REPO_ID = "repo-1";

const parentBranch = {
  id: "parent-id",
  name: "user/parent-branch",
  isCurrent: true,
} as unknown as LoreBranchListEntryEventData;

interface Options {
  local?: Record<string, LoreBranchListEntryEventData>;
  selectedBranchId?: string | null;
  branchName?: string;
  defaultBranchName?: string;
}

function makeState({
  local = { [parentBranch.id]: parentBranch },
  selectedBranchId = null,
  branchName = "user/child-branch",
  defaultBranchName = "main",
}: Options = {}): RootState {
  return {
    repositories: {
      list: {
        [REPO_ID]: {
          id: REPO_ID,
          statusRevision: { branch: selectedBranchId, branchName },
          defaultBranchName,
        },
      },
      lastLoadedRepositoryHash: REPO_ID,
    },
    branches: {
      list: { [REPO_ID]: { local, remote: {} } },
      selectedBranchId,
    },
  } as unknown as RootState;
}

describe("lastLoadedRepositorySelectedBranchSelector", () => {
  it("resolves selectedBranchId against the entry ids first", () => {
    const state = makeState({
      local: {
        [parentBranch.id]: parentBranch,
        "switched-id": {
          id: "switched-id",
          name: "user/child-branch",
        } as unknown as LoreBranchListEntryEventData,
      },
      selectedBranchId: "switched-id",
    });

    expect(lastLoadedRepositorySelectedBranchSelector(state)?.id).toBe(
      "switched-id"
    );
  });

  // The cold-start case: a branch created + switched to via the CLI while the
  // app was closed is absent from the rehydrated list, whose isCurrent still
  // flags its parent.
  it("reports the revision's branch over a rehydrated isCurrent flag", () => {
    const state = makeState();

    expect(lastLoadedRepositorySelectedBranchSelector(state)?.name).toBe(
      "user/child-branch"
    );
  });

  it("returns the real entry when the revision's branch is in the list", () => {
    const state = makeState({
      local: {
        [parentBranch.id]: parentBranch,
        "current-id": {
          id: "current-id",
          name: "user/child-branch",
        } as unknown as LoreBranchListEntryEventData,
      },
    });

    // The real entry, not a synthesized name-only one — consumers read .id.
    expect(lastLoadedRepositorySelectedBranchSelector(state)?.id).toBe(
      "current-id"
    );
  });

  it("falls back to isCurrent when the revision carries no branch name", () => {
    const state = makeState({ branchName: "" });

    expect(lastLoadedRepositorySelectedBranchSelector(state)?.id).toBe(
      parentBranch.id
    );
  });

  it("falls back to the default branch name when nothing else resolves", () => {
    const state = makeState({ local: {}, branchName: "" });

    expect(lastLoadedRepositorySelectedBranchSelector(state)?.name).toBe(
      "main"
    );
  });

  it("returns null when there is nothing to name a branch with", () => {
    const state = makeState({
      local: {},
      branchName: "",
      defaultBranchName: "",
    });

    expect(lastLoadedRepositorySelectedBranchSelector(state)).toBeNull();
  });

  it("returns null when there is no loaded repository", () => {
    const state = {
      repositories: { list: {}, lastLoadedRepositoryHash: "" },
      branches: { list: {}, selectedBranchId: null, defaultBranchName: "main" },
    } as unknown as RootState;

    expect(lastLoadedRepositorySelectedBranchSelector(state)).toBeNull();
  });
});
