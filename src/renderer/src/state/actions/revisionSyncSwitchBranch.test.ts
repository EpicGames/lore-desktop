// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import {
  isRevisionSyncBranchUnreachable,
  revisionSyncSwitchBranchName,
} from "./revisionSyncSwitchBranch";

import type { RootState } from "../store";

const REPO_ID = "repo-1";

function stateWith(selectedBranchId: string | null): RootState {
  return {
    branches: {
      selectedBranchId,
      list: {
        [REPO_ID]: {
          local: {
            "b-current": { name: "feature" },
            "b-main": { name: "main" },
          },
          remote: {
            "b-main": { name: "main" },
            "b-remote-only": { name: "release" },
          },
        },
      },
    },
  } as unknown as RootState;
}

describe("revisionSyncSwitchBranchName", () => {
  it("names a different branch the host knows", () => {
    expect(
      revisionSyncSwitchBranchName(stateWith("b-current"), REPO_ID, "b-main")
    ).toBe("main");
  });

  it("is null for the current branch", () => {
    expect(
      revisionSyncSwitchBranchName(stateWith("b-current"), REPO_ID, "b-current")
    ).toBeNull();
  });

  it("is null for an id the branch list cannot name", () => {
    expect(
      revisionSyncSwitchBranchName(stateWith("b-current"), REPO_ID, "b-gone")
    ).toBeNull();
  });

  it("names a branch that exists only remotely", () => {
    expect(
      revisionSyncSwitchBranchName(
        stateWith("b-current"),
        REPO_ID,
        "b-remote-only"
      )
    ).toBe("release");
  });

  it.each([
    ["no branch id", stateWith("b-current"), REPO_ID, undefined],
    ["no repository", stateWith("b-current"), undefined, "b-main"],
    ["no current branch", stateWith(null), REPO_ID, "b-main"],
  ] as const)("is null with %s", (_label, state, repositoryId, branchId) => {
    expect(
      revisionSyncSwitchBranchName(state, repositoryId, branchId)
    ).toBeNull();
  });
});

describe("isRevisionSyncBranchUnreachable", () => {
  it.each([
    ["another branch the list can't name", "b-current", "b-gone", true],
    ["another named branch", "b-current", "b-main", false],
    ["a remote-only branch", "b-current", "b-remote-only", false],
    ["the current branch", "b-current", "b-current", false],
    ["no branch id", "b-current", undefined, false],
    ["no current branch yet", null, "b-gone", false],
  ] as const)("for %s: %s", (_label, current, branchId, expected) => {
    expect(
      isRevisionSyncBranchUnreachable(stateWith(current), REPO_ID, branchId)
    ).toBe(expected);
  });
});
