// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { buildConflictsUrl } from "@renderer/utils/urlHelpers";

import { selectedFileDiffIsLoadingSelector } from "./lastLoadedRepositoryFileTreeSelectedFileSelector";

import type { RootState } from "../store";

const REPO_ID = "repo-1";
const REPO_HASH = "hash-1";
const REVISION = "rev-1";

type FileEntry = { isLoading?: boolean; isBinary?: boolean };

// Builds the slice of RootState the loading gate reads. `path` is the
// unslashed status path (e.g. "foo.txt"); the selected file is keyed as
// "/path" in filesTree, matching the conflicts route the gate resolves.
function buildState({
  path,
  flagConflict = true,
  fileEntry,
  conflictInitialized = false,
  conflictOriginalContent,
}: {
  path: string;
  flagConflict?: boolean;
  fileEntry?: FileEntry | null;
  conflictInitialized?: boolean;
  conflictOriginalContent?: string;
}): RootState {
  const files: Record<string, unknown> = {};
  if (fileEntry !== null) {
    files[`/${path}`] = {
      file: { isBinary: fileEntry?.isBinary ?? false },
      isLoading: fileEntry?.isLoading ?? false,
    };
  }

  return {
    repositories: {
      lastLoadedRepositoryHash: REPO_HASH,
      list: {
        [REPO_HASH]: {
          id: REPO_ID,
          statusRevision: { revisionLocal: REVISION },
          statusFiles: [{ path, flagConflict }],
        },
      },
    },
    router: { location: { pathname: buildConflictsUrl(REPO_ID, path) } },
    filesTree: { files: { [REVISION]: files } },
    submitFlow: {
      conflictInitialized: conflictInitialized
        ? { [REPO_ID]: { [path]: true } }
        : {},
      conflictOriginalContents:
        conflictOriginalContent !== undefined
          ? { [REPO_ID]: { [path]: conflictOriginalContent } }
          : {},
    },
  } as unknown as RootState;
}

describe("selectedFileDiffIsLoadingSelector", () => {
  it("keeps a text conflict loading until it is backed up or initialised", () => {
    expect(
      selectedFileDiffIsLoadingSelector(buildState({ path: "foo.txt" }))
    ).toBe(true);
  });

  it("clears once conflictInitialized is set (delete/modify conflict, ref 20509)", () => {
    expect(
      selectedFileDiffIsLoadingSelector(
        buildState({ path: "foo.txt", conflictInitialized: true })
      )
    ).toBe(false);
  });

  it("clears once original content is backed up", () => {
    expect(
      selectedFileDiffIsLoadingSelector(
        buildState({ path: "foo.txt", conflictOriginalContent: "markered" })
      )
    ).toBe(false);
  });

  it("treats an empty-string backup as uninitialised and keeps loading", () => {
    expect(
      selectedFileDiffIsLoadingSelector(
        buildState({ path: "foo.txt", conflictOriginalContent: "" })
      )
    ).toBe(true);
  });

  it("does not gate an image conflict that never runs initConflictFile (ref 20509)", () => {
    // A missing-on-disk image reports isBinary:false, so the `!isBinary`
    // check alone wouldn't exclude it; the explicit image guard must.
    expect(
      selectedFileDiffIsLoadingSelector(
        buildState({ path: "logo.png", fileEntry: { isBinary: false } })
      )
    ).toBe(false);
  });

  it("does not gate a binary conflict", () => {
    expect(
      selectedFileDiffIsLoadingSelector(
        buildState({ path: "app.bin", fileEntry: { isBinary: true } })
      )
    ).toBe(false);
  });

  it("reports loading while the file entry itself is still loading", () => {
    expect(
      selectedFileDiffIsLoadingSelector(
        buildState({
          path: "foo.txt",
          fileEntry: { isLoading: true },
          conflictInitialized: true,
        })
      )
    ).toBe(true);
  });

  it("is not loading for a non-conflict file", () => {
    expect(
      selectedFileDiffIsLoadingSelector(
        buildState({ path: "foo.txt", flagConflict: false })
      )
    ).toBe(false);
  });
});
