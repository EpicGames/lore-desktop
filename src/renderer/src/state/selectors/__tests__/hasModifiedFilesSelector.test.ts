// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { hashRepositoryPath } from "@renderer/utils/hashRepositoryPath";
import { describe, expect, it } from "vitest";

import { hasModifiedFilesSelector } from "../lastLoadedRepositoryChangesFileTreeSelector";

import type { LoreRepositoryStatusFileEventData } from "@lore-vcs/sdk/types/events";
import type { RootState } from "@renderer/state/store";

const REPO_PATH = "/repos/has-modified";
const REPO_KEY = hashRepositoryPath(REPO_PATH);

const buildState = (
  statusFiles: Partial<LoreRepositoryStatusFileEventData>[]
): RootState =>
  ({
    repositories: {
      lastLoadedRepositoryHash: REPO_KEY,
      list: {
        [REPO_KEY]: {
          id: "repo-1",
          repositoryPath: REPO_PATH,
          statusFiles,
          statusRevision: { revisionLocal: "rev-1" },
        },
      },
    },
  }) as unknown as RootState;

describe("hasModifiedFilesSelector", () => {
  it("returns false when status reports no changes", () => {
    expect(hasModifiedFilesSelector(buildState([]))).toBe(false);
  });

  it("returns true when status reports a change", () => {
    expect(hasModifiedFilesSelector(buildState([{ path: "src/a.ts" }]))).toBe(
      true
    );
  });

  // Semantic change vs the old tree-based selector: a deleted root-level file
  // never materializes in the changes tree, so the old selector answered
  // false. Status still reports it, and it is a real pending change.
  it("returns true for a deleted root-level file", () => {
    expect(
      hasModifiedFilesSelector(
        buildState([{ path: "root.ts", action: 3 } as never])
      )
    ).toBe(true);
  });
});
