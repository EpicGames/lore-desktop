// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { initConflictFile } from "./initConflictFile";
import {
  setConflictInitialized,
  setConflictOriginalContent,
} from "../slices/submitFlowSlice";

import type { RootState } from "../store";

const REPO_ID = "repo-1";
const FILE_PATH = "src/foo.txt";

const encode = (text: string) => new TextEncoder().encode(text);

const loadRepositoryFile = vi.fn();
const loadConflictBackup = vi.fn();
const copyRepoFileToTemp = vi.fn();

beforeEach(() => {
  loadRepositoryFile.mockReset();
  loadConflictBackup.mockReset();
  copyRepoFileToTemp.mockReset();

  // jsdom provides `window`; stub only the api surface the thunk touches.
  (window as unknown as { api: unknown }).api = {
    loadRepositoryFile,
    loadConflictBackup,
    copyRepoFileToTemp,
  };
});

// Minimal getState returning the conflictOriginalContents map the thunk reads
// to decide whether the file is already initialised.
const makeGetState =
  (existing: Record<string, Record<string, string>> = {}) =>
  () =>
    ({
      submitFlow: { conflictOriginalContents: existing },
    }) as unknown as RootState;

const run = (getState = makeGetState()) => {
  const dispatch = vi.fn();
  return initConflictFile({ repositoryId: REPO_ID, filePath: FILE_PATH })(
    dispatch,
    getState,
    undefined
  ).then(() => dispatch);
};

describe("initConflictFile", () => {
  it("marks the file initialised when there are no markers and no temp backup (delete/modify conflict)", async () => {
    loadRepositoryFile.mockResolvedValue({ content: "", byteLength: 0 });
    loadConflictBackup.mockResolvedValue({ content: "", byteLength: 0 });

    const dispatch = await run();

    expect(dispatch).toHaveBeenCalledWith(
      setConflictInitialized({ repositoryId: REPO_ID, filePath: FILE_PATH })
    );
    expect(copyRepoFileToTemp).not.toHaveBeenCalled();
  });

  it("backs up the markerless working copy for a remote-deleted/local-modified conflict", async () => {
    // Local content present, no conflict markers, no temp backup: the remote
    // side deleted the file. The local content must be backed up so the
    // deleted-side detection survives a resolution that empties the file.
    const localContent = "local change";
    loadRepositoryFile.mockResolvedValue({
      content: encode(localContent),
      byteLength: encode(localContent).byteLength,
    });
    loadConflictBackup.mockResolvedValue({ content: "", byteLength: 0 });

    const dispatch = await run();

    expect(dispatch).toHaveBeenCalledWith(
      setConflictOriginalContent({
        repositoryId: REPO_ID,
        filePath: FILE_PATH,
        content: localContent,
      })
    );
    expect(dispatch).toHaveBeenCalledWith(
      setConflictInitialized({ repositoryId: REPO_ID, filePath: FILE_PATH })
    );
  });

  it("backs up the working copy and stores original content when markers are present", async () => {
    const markered = "a\n<<<<<<< ours\nx\n=======\ny\n>>>>>>> theirs\nb\n";
    loadRepositoryFile.mockResolvedValue({
      content: encode(markered),
      byteLength: encode(markered).byteLength,
    });

    const dispatch = await run();

    expect(copyRepoFileToTemp).toHaveBeenCalledWith(FILE_PATH);
    expect(dispatch).toHaveBeenCalledWith(
      setConflictOriginalContent({
        repositoryId: REPO_ID,
        filePath: FILE_PATH,
        content: markered,
      })
    );
    expect(loadConflictBackup).not.toHaveBeenCalled();
  });

  it("falls back to the temp backup when the working copy has no markers", async () => {
    const backup = "a\n<<<<<<< ours\nx\n=======\ny\n>>>>>>> theirs\nb\n";
    loadRepositoryFile.mockResolvedValue({ content: "", byteLength: 0 });
    loadConflictBackup.mockResolvedValue({
      content: encode(backup),
      byteLength: encode(backup).byteLength,
    });

    const dispatch = await run();

    expect(dispatch).toHaveBeenCalledWith(
      setConflictOriginalContent({
        repositoryId: REPO_ID,
        filePath: FILE_PATH,
        content: backup,
      })
    );
    expect(copyRepoFileToTemp).not.toHaveBeenCalled();
  });

  it("returns early without reading disk when original content is already cached", async () => {
    const getState = makeGetState({ [REPO_ID]: { [FILE_PATH]: "cached" } });

    const dispatch = await run(getState);

    expect(loadRepositoryFile).not.toHaveBeenCalled();
    const dispatchedTypes = dispatch.mock.calls.map((c) => c[0]?.type);
    expect(dispatchedTypes).not.toContain(setConflictInitialized.type);
    expect(dispatchedTypes).not.toContain(setConflictOriginalContent.type);
  });

  it("treats a cached empty string as uninitialised and re-evaluates", async () => {
    const getState = makeGetState({ [REPO_ID]: { [FILE_PATH]: "" } });
    loadRepositoryFile.mockResolvedValue({ content: "", byteLength: 0 });
    loadConflictBackup.mockResolvedValue({ content: "", byteLength: 0 });

    const dispatch = await run(getState);

    expect(loadRepositoryFile).toHaveBeenCalled();
    expect(dispatch).toHaveBeenCalledWith(
      setConflictInitialized({ repositoryId: REPO_ID, filePath: FILE_PATH })
    );
  });
});
