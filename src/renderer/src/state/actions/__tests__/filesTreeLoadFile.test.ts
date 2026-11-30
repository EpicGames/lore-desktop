// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { awaitLoreInvoke } from "@renderer/utils/awaitLoreInvoke";
import { describe, expect, it, vi } from "vitest";

import { filesTreeLoadFile } from "../filesTreeLoadFile";

vi.mock("@renderer/utils/awaitLoreInvoke", () => ({
  awaitLoreInvoke: vi.fn(() => Promise.reject(new Error("fileDiff failed"))),
}));

describe("filesTreeLoadFile", () => {
  it("loads a file too large to preview without asking for its diff", async () => {
    const file = {
      content: new ArrayBuffer(0),
      byteLength: 40_000_000,
      size: 40_000_000,
      isBinary: true,
      isTooLargeToPreview: true,
    };
    (window as unknown as { api: unknown }).api = {
      loadRepositoryFile: () => Promise.resolve(file),
    };

    const action = await filesTreeLoadFile({
      hashId: "rev-1",
      path: "/huge.log",
      repositoryPath: "/repo",
    })(vi.fn(), () => ({}), undefined);

    expect(awaitLoreInvoke).not.toHaveBeenCalled();
    expect(action.type).toBe(filesTreeLoadFile.fulfilled.type);
    expect(action.payload).toEqual({
      file,
      fileDiffData: null,
      metadata: null,
    });
  });
});
