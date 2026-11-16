// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { lastLoadedRepositoryHasLoadedTreeSelector } from "./lastLoadedRepositoryHasLoadedTreeSelector";

import type { RootState } from "../store";

const REPO_HASH = "hash-1";
const REVISION = "rev-a";

function buildState(filesList: Record<string, unknown[]>): RootState {
  return {
    repositories: {
      lastLoadedRepositoryHash: REPO_HASH,
      list: {
        [REPO_HASH]: {
          id: "repo-1",
          repositoryPath: "/repo",
          statusRevision: { revisionLocal: REVISION },
        },
      },
    },
    filesTree: { list: filesList },
  } as unknown as RootState;
}

describe("lastLoadedRepositoryHasLoadedTreeSelector", () => {
  it("returns false when nothing has been listed yet for this revision", () => {
    expect(lastLoadedRepositoryHasLoadedTreeSelector(buildState({}))).toBe(
      false
    );
  });

  it("returns false for an empty listing", () => {
    expect(
      lastLoadedRepositoryHasLoadedTreeSelector(buildState({ [REVISION]: [] }))
    ).toBe(false);
  });

  it("returns true once the root listing has nodes", () => {
    expect(
      lastLoadedRepositoryHasLoadedTreeSelector(
        buildState({ [REVISION]: [{ name: "Content" }] })
      )
    ).toBe(true);
  });

  it("returns false when there is no last-loaded repository", () => {
    const state = {
      repositories: { lastLoadedRepositoryHash: "", list: {} },
      filesTree: { list: {} },
    } as unknown as RootState;

    expect(lastLoadedRepositoryHasLoadedTreeSelector(state)).toBe(false);
  });
});
