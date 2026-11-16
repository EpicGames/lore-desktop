// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { revisionsHistorySelectedBranchIdSelector } from "../revisionsHistorySelectedBranchIdSelector";

import type { RootState } from "../../store";

const REPO_ID = "repo-1";
const DEFAULT_BRANCH_ID = "main-id";

interface Options {
  // revisions.selectedRevisionsBranchId — the manual dropdown override.
  manualBranchId?: string | null;
  // Whether loreBranchList has populated branches.list[repo].local.
  branchListLoaded?: boolean;
}

function makeState({
  manualBranchId = null,
  branchListLoaded = false,
}: Options = {}): RootState {
  return {
    repositories: {
      list: {
        [REPO_ID]: {
          id: REPO_ID,
          statusRevision: {
            branch: DEFAULT_BRANCH_ID,
            branchName: "main",
          },
        },
      },
      lastLoadedRepositoryHash: REPO_ID,
    },
    revisions: {
      selectedRevisionsBranchId: manualBranchId,
    },
    branches: {
      list: branchListLoaded
        ? {
            [REPO_ID]: {
              local: {
                [DEFAULT_BRANCH_ID]: {
                  id: DEFAULT_BRANCH_ID,
                  name: "main",
                  isCurrent: true,
                },
              },
              remote: {},
            },
          }
        : {},
      selectedBranchId: DEFAULT_BRANCH_ID,
      defaultBranchName: "main",
    },
  } as unknown as RootState;
}

describe("revisionsHistorySelectedBranchIdSelector", () => {
  it("resolves the default branch id before the branch list loads", () => {
    // Regression: previously returned null here (currentBranch synthesized from
    // statusRevision carries no id), showing the "-" placeholder and no revisions.
    const state = makeState({ branchListLoaded: false });

    expect(revisionsHistorySelectedBranchIdSelector(state)).toBe(
      DEFAULT_BRANCH_ID
    );
  });

  it("follows the current branch id once the branch list loads", () => {
    const state = makeState({ branchListLoaded: true });

    expect(revisionsHistorySelectedBranchIdSelector(state)).toBe(
      DEFAULT_BRANCH_ID
    );
  });

  it("keeps the manual selection when the user has changed the dropdown", () => {
    const state = makeState({
      manualBranchId: "feature-id",
      branchListLoaded: true,
    });

    expect(revisionsHistorySelectedBranchIdSelector(state)).toBe("feature-id");
  });

  it("returns null when there is no loaded repository", () => {
    const state = {
      repositories: { list: {}, lastLoadedRepositoryHash: null },
      revisions: { selectedRevisionsBranchId: null },
      branches: { list: {}, selectedBranchId: null, defaultBranchName: "main" },
    } as unknown as RootState;

    expect(revisionsHistorySelectedBranchIdSelector(state)).toBeNull();
  });
});
