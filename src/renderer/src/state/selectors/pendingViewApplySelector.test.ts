// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { pendingViewApplyForCurrentRepositorySelector } from "./pendingViewApplySelector";

import type { PendingViewApply } from "../slices/pendingViewApplySlice";
import type { RootState } from "../store";

const REPO_HASH = "hash-1";
const REPO_PATH = "/repos/fortnite";

const PENDING: PendingViewApply = {
  repositoryPath: REPO_PATH,
  repositoryId: "repo-1",
  view: { kind: "custom", name: null, rules: ["/Engine"] },
};

function buildState(
  pending: PendingViewApply | null,
  repositoryPath: string | undefined
): RootState {
  return {
    pendingViewApply: { pending },
    repositories: {
      lastLoadedRepositoryHash: REPO_HASH,
      list: {
        [REPO_HASH]: repositoryPath
          ? { id: "repo-1", repositoryPath }
          : undefined,
      },
    },
  } as unknown as RootState;
}

describe("pendingViewApplyForCurrentRepositorySelector", () => {
  it("returns the pending apply when it matches the current repository's path", () => {
    expect(
      pendingViewApplyForCurrentRepositorySelector(
        buildState(PENDING, REPO_PATH)
      )
    ).toEqual(PENDING);
  });

  it("returns null when the pending apply belongs to a different path", () => {
    expect(
      pendingViewApplyForCurrentRepositorySelector(
        buildState(PENDING, "/repos/other")
      )
    ).toBeNull();
  });

  it("returns null when nothing is loaded yet", () => {
    expect(
      pendingViewApplyForCurrentRepositorySelector(
        buildState(PENDING, undefined)
      )
    ).toBeNull();
  });

  it("returns null when nothing is pending", () => {
    expect(
      pendingViewApplyForCurrentRepositorySelector(buildState(null, REPO_PATH))
    ).toBeNull();
  });
});
