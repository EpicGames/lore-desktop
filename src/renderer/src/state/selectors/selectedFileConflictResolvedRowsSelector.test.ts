// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { buildConflictsUrl } from "@renderer/utils/urlHelpers";
import { describe, expect, it } from "vitest";

import { selectedFileConflictResolvedRowsSelector } from "./selectedFileConflictResolvedRowsSelector";

import type { RootState } from "../store";

const REPO_ID = "repo-1";
const REPO_HASH = "hash-1";
const REVISION = "rev-1";
const PATH = "foo.txt";

const encode = (s: string) => new TextEncoder().encode(s).buffer;

const fileEntry = (content: string) => ({
  file: {
    content: encode(content),
    byteLength: encode(content).byteLength,
    size: encode(content).byteLength,
  },
  metadata: null,
});

// Builds the slice of RootState the selector reads. Each variant arg is the
// file content; omit (undefined) to represent an absent ~mine/~theirs/~base
// temp file or an absent working-copy (main) file.
function buildState({
  base,
  mine,
  theirs,
  main,
  original,
}: {
  base?: string;
  mine?: string;
  theirs?: string;
  main?: string;
  // Init-time working-copy backup (conflictOriginalContents), keyed by the
  // unslashed path — set by initConflictFile, survives a resolution.
  original?: string;
}): RootState {
  const files: Record<string, unknown> = {};
  if (base !== undefined) files[`/${PATH}~base`] = fileEntry(base);
  if (mine !== undefined) files[`/${PATH}~mine`] = fileEntry(mine);
  if (theirs !== undefined) files[`/${PATH}~theirs`] = fileEntry(theirs);
  if (main !== undefined) files[`/${PATH}`] = fileEntry(main);

  return {
    repositories: {
      lastLoadedRepositoryHash: REPO_HASH,
      list: {
        [REPO_HASH]: {
          id: REPO_ID,
          statusRevision: { revisionLocal: REVISION },
        },
      },
    },
    router: { location: { pathname: buildConflictsUrl(REPO_ID, PATH) } },
    filesTree: { files: { [REVISION]: files } },
    submitFlow: {
      conflictOriginalContents:
        original !== undefined ? { [REPO_ID]: { [PATH]: original } } : {},
    },
  } as unknown as RootState;
}

describe("selectedFileConflictResolvedRowsSelector — deleted-side detection", () => {
  it("flags only the current side when local deleted and remote modified", () => {
    // Local deleted: no ~mine, no main file; remote's content is in ~theirs.
    const result = selectedFileConflictResolvedRowsSelector(
      buildState({ base: "original", theirs: "remote change" })
    );

    expect(result?.isCurrentFileDeleted).toBe(true);
    expect(result?.isIncomingFileDeleted).toBe(false);
    expect(result?.ours.content).toBe("");
    expect(result?.theirs.content).toBe("remote change");
  });

  it("flags only the incoming side when remote deleted and local modified", () => {
    // Remote deleted: no ~theirs, no ~mine — the local modification lives in
    // the working-copy (main) file, which the current side must fall back to.
    const result = selectedFileConflictResolvedRowsSelector(
      buildState({ base: "original", main: "local change" })
    );

    expect(result?.isIncomingFileDeleted).toBe(true);
    expect(result?.isCurrentFileDeleted).toBe(false);
    expect(result?.ours.content).toBe("local change");
    expect(result?.theirs.content).toBe("");
  });

  it("flags neither side for a normal both-modified conflict", () => {
    const result = selectedFileConflictResolvedRowsSelector(
      buildState({
        base: "original",
        mine: "local change",
        theirs: "remote change",
        main: "<<<<<<< mine\nlocal change\n=======\nremote change\n>>>>>>> theirs",
      })
    );

    expect(result?.isCurrentFileDeleted).toBe(false);
    expect(result?.isIncomingFileDeleted).toBe(false);
    expect(result?.ours.content).toBe("local change");
    expect(result?.theirs.content).toBe("remote change");
  });

  it("keeps the incoming side deleted after the resolution empties the working file", () => {
    // After accept-incoming the working (main) file is removed, but the
    // init-time backup (conflictOriginalContents) preserves the local content,
    // so the deleted side must not flip from incoming to current.
    const result = selectedFileConflictResolvedRowsSelector(
      buildState({ base: "original", original: "local change" })
    );

    expect(result?.isIncomingFileDeleted).toBe(true);
    expect(result?.isCurrentFileDeleted).toBe(false);
    expect(result?.ours.content).toBe("local change");
  });

  it("returns null when no conflict variants are present", () => {
    expect(
      selectedFileConflictResolvedRowsSelector(buildState({ main: "x" }))
    ).toBeNull();
  });

  it("flags the current side as deleted for a no-base conflict (only ~theirs)", () => {
    // Current deleted a file that the incoming side modified: lore writes only
    // ~theirs, no ~base/~mine/main. The current side has no content, so it's a
    // current-side deletion with an empty base — not a both-sides conflict.
    const result = selectedFileConflictResolvedRowsSelector(
      buildState({ theirs: "remote change" })
    );

    expect(result).not.toBeNull();
    expect(result?.isCurrentFileDeleted).toBe(true);
    expect(result?.isIncomingFileDeleted).toBe(false);
    expect(result?.ours.content).toBe("");
    expect(result?.theirs.content).toBe("remote change");
    expect(result?.base.content).toBe("");
  });
});
