// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  filesTreeLoadFile,
  filesTreeLoadFileContentRead,
} from "./filesTreeLoadFile";

const awaitLoreInvokeMock = vi.fn();

vi.mock("@renderer/utils/awaitLoreInvoke", () => ({
  awaitLoreInvoke: (options: unknown) => awaitLoreInvokeMock(options),
}));

const statusFiles: { path: string; flagConflict?: boolean }[] = [];
vi.mock("../selectors/lastLoadedRepositorySelector", () => ({
  lastLoadedRepositorySelector: () => ({ statusFiles }),
}));

const file = { content: new ArrayBuffer(3), byteLength: 3, isBinary: false };
const arg = { hashId: "rev-1", path: "/a.txt", repositoryPath: "/repo" };

describe("filesTreeLoadFile", () => {
  let finishDiff = () => {};

  beforeEach(() => {
    vi.stubGlobal("window", {
      api: { loadRepositoryFile: vi.fn().mockResolvedValue(file) },
    });
    awaitLoreInvokeMock.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          finishDiff = resolve;
        })
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    awaitLoreInvokeMock.mockReset();
    statusFiles.length = 0;
  });

  const startLoad = async () => {
    const dispatch = vi.fn();
    const loading = filesTreeLoadFile(arg)(dispatch, () => ({}), undefined);
    await vi.waitFor(() => expect(awaitLoreInvokeMock).toHaveBeenCalled());
    const contentRead = dispatch.mock.calls
      .map(([action]) => action)
      .find(filesTreeLoadFileContentRead.match);
    return { dispatch, loading, contentRead };
  };

  it("skips the early display for a conflict's side file", async () => {
    const dispatch = vi.fn();
    const loading = filesTreeLoadFile({ ...arg, filePath: "/a.txt" })(
      dispatch,
      () => ({}),
      undefined
    );
    await vi.waitFor(() => expect(awaitLoreInvokeMock).toHaveBeenCalled());
    expect(
      dispatch.mock.calls.some(([action]) =>
        filesTreeLoadFileContentRead.match(action)
      )
    ).toBe(false);

    finishDiff();
    await loading;
  });

  it("skips the early display for a cancelled load", async () => {
    let finishRead = () => {};
    vi.stubGlobal("window", {
      api: {
        loadRepositoryFile: vi.fn(
          () =>
            new Promise((resolve) => {
              finishRead = () => resolve(file);
            })
        ),
      },
    });
    const dispatch = vi.fn();
    const loading = filesTreeLoadFile(arg)(dispatch, () => ({}), undefined);
    loading.abort();
    finishRead();
    await loading;

    expect(
      dispatch.mock.calls.some(([action]) =>
        filesTreeLoadFileContentRead.match(action)
      )
    ).toBe(false);
  });

  it("waits for the full load for a file in conflict", async () => {
    statusFiles.push({ path: "a.txt", flagConflict: true });
    const { loading, contentRead } = await startLoad();

    expect(contentRead).toBeUndefined();

    finishDiff();
    await loading;
  });

  it("still shows a file early when only another file is in conflict", async () => {
    statusFiles.push({ path: "b.txt", flagConflict: true });
    const { loading, contentRead } = await startLoad();

    expect(contentRead).toBeDefined();

    finishDiff();
    await loading;
  });

  it("publishes the content before fileDiff finishes", async () => {
    const dispatch = vi.fn();
    const loading = filesTreeLoadFile(arg)(dispatch, () => ({}), undefined);
    await vi.waitFor(() => expect(awaitLoreInvokeMock).toHaveBeenCalled());

    const contentRead = dispatch.mock.calls
      .map(([action]) => action)
      .find(filesTreeLoadFileContentRead.match);
    expect(contentRead?.payload).toEqual({
      hashId: "rev-1",
      path: "/a.txt",
      requestId: loading.requestId,
      file,
    });
    expect(
      dispatch.mock.calls.some(([action]) =>
        filesTreeLoadFile.fulfilled.match(action)
      )
    ).toBe(false);

    finishDiff();
    await loading;
  });
});
