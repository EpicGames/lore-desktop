// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { lastLoadedRepositoryHasActiveConflictResolutionSelector } from "./lastLoadedRepositoryHasActiveConflictResolutionSelector";

import type { RootState } from "../store";

const REPO_ID = "repo-1";
const REPO_HASH = "hash-1";
const PATH = "foo.txt";

function buildState({
  withRepo = true,
  originalContents,
  initialized,
}: {
  withRepo?: boolean;
  originalContents?: { [filePath: string]: string | undefined };
  initialized?: { [filePath: string]: true | undefined };
} = {}): RootState {
  return {
    repositories: {
      lastLoadedRepositoryHash: REPO_HASH,
      list: withRepo ? { [REPO_HASH]: { id: REPO_ID } } : {},
    },
    submitFlow: {
      conflictOriginalContents: originalContents
        ? { [REPO_ID]: originalContents }
        : {},
      conflictInitialized: initialized ? { [REPO_ID]: initialized } : {},
    },
  } as unknown as RootState;
}

describe("lastLoadedRepositoryHasActiveConflictResolutionSelector", () => {
  it("returns false when there is no last-loaded repository", () => {
    expect(
      lastLoadedRepositoryHasActiveConflictResolutionSelector(
        buildState({ withRepo: false })
      )
    ).toBe(false);
  });

  it("returns false when the repo has no conflict resolution state", () => {
    expect(
      lastLoadedRepositoryHasActiveConflictResolutionSelector(buildState())
    ).toBe(false);
  });

  it("returns true when conflictOriginalContents has a defined entry", () => {
    expect(
      lastLoadedRepositoryHasActiveConflictResolutionSelector(
        buildState({ originalContents: { [PATH]: "original content" } })
      )
    ).toBe(true);
  });

  it("returns true when conflictInitialized has a true entry", () => {
    expect(
      lastLoadedRepositoryHasActiveConflictResolutionSelector(
        buildState({ initialized: { [PATH]: true } })
      )
    ).toBe(true);
  });

  it("returns false when entries exist but are undefined (pruned)", () => {
    expect(
      lastLoadedRepositoryHasActiveConflictResolutionSelector(
        buildState({
          originalContents: { [PATH]: undefined },
          initialized: { [PATH]: undefined },
        })
      )
    ).toBe(false);
  });
});
