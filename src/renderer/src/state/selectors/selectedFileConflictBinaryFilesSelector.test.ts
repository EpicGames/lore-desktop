// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it, vi } from "vitest";

import { fileTreeSelectedPathSelector } from "./fileTreeSelectedPathSelector";
import { lastLoadedRepositoryRevisionSelector } from "./lastLoadedRepositoryFileTreeSelectedFileSelector";
import { selectedFileConflictBinaryFilesSelector } from "./selectedFileConflictBinaryFilesSelector";

import type { RootState } from "../store";

vi.mock("./fileTreeSelectedPathSelector", () => ({
  fileTreeSelectedPathSelector: vi.fn(),
}));

vi.mock("./lastLoadedRepositoryFileTreeSelectedFileSelector", () => ({
  lastLoadedRepositoryRevisionSelector: vi.fn(),
}));

describe("selectedFileConflictBinaryFilesSelector", () => {
  it("marks each side that is over the preview limit", () => {
    vi.mocked(fileTreeSelectedPathSelector).mockReturnValue("/big.log");
    vi.mocked(lastLoadedRepositoryRevisionSelector).mockReturnValue("rev-1");
    const tooLarge = {
      file: {
        content: new ArrayBuffer(0),
        byteLength: 40 * 1024 * 1024,
        size: 40 * 1024 * 1024,
        isBinary: true,
        isTooLargeToPreview: true,
      },
    };
    const state = {
      filesTree: {
        files: {
          "rev-1": {
            "/big.log": tooLarge,
            "/big.log~theirs": {
              file: {
                content: new ArrayBuffer(0),
                byteLength: 8,
                isBinary: true,
              },
            },
          },
        },
      },
    } as unknown as RootState;

    const result = selectedFileConflictBinaryFilesSelector(state);

    expect(result?.ours.isTooLargeToPreview).toBe(true);
    expect(result?.theirs.isTooLargeToPreview).toBeFalsy();
  });
});
