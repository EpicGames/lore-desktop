// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from "vitest";

import { loreMarkDirty, MARK_DIRTY_CHUNK_SIZE } from "./loreMarkDirty";

import type { AwaitLoreInvokeOptions } from "@renderer/utils/awaitLoreInvoke";

const awaitLoreInvokeMock = vi.fn();
vi.mock("@renderer/utils/awaitLoreInvoke", () => ({
  awaitLoreInvoke: (options: AwaitLoreInvokeOptions<unknown>) =>
    awaitLoreInvokeMock(options),
}));

const pathsSent = () =>
  awaitLoreInvokeMock.mock.calls.map(
    ([options]) =>
      (options as AwaitLoreInvokeOptions<{ paths: string[] }>).args.loreLibArgs
        .paths
  );

const run = (paths: string[]) =>
  loreMarkDirty({ repositoryPath: "/repo", paths })(
    vi.fn(),
    vi.fn(),
    undefined
  );

beforeEach(() => {
  awaitLoreInvokeMock.mockReset().mockResolvedValue({ status: 0 });
});

describe("loreMarkDirty", () => {
  it("sends nothing for no paths", async () => {
    await run([]);
    expect(awaitLoreInvokeMock).not.toHaveBeenCalled();
  });

  it("splits a large path list into bounded calls, in order", async () => {
    const paths = Array.from(
      { length: MARK_DIRTY_CHUNK_SIZE * 2 + 5 },
      (_, i) => `/repo/f${i}`
    );

    const action = await run(paths);

    expect(loreMarkDirty.fulfilled.match(action)).toBe(true);
    const sent = pathsSent();
    expect(sent.map((chunk) => chunk.length)).toEqual([
      MARK_DIRTY_CHUNK_SIZE,
      MARK_DIRTY_CHUNK_SIZE,
      5,
    ]);
    expect(sent.flat()).toEqual(paths);
  });

  it("stops and rejects when a chunk fails", async () => {
    awaitLoreInvokeMock
      .mockResolvedValueOnce({ status: 0 })
      .mockRejectedValueOnce(new Error("dirty failed"));
    const paths = Array.from(
      { length: MARK_DIRTY_CHUNK_SIZE * 3 },
      (_, i) => `/repo/f${i}`
    );

    const action = await run(paths);

    expect(loreMarkDirty.rejected.match(action)).toBe(true);
    expect(awaitLoreInvokeMock).toHaveBeenCalledTimes(2);
  });

  it("hands back the failed chunk and every chunk after it", async () => {
    awaitLoreInvokeMock
      .mockResolvedValueOnce({ status: 0 })
      .mockRejectedValueOnce(new Error("repository is not the one loaded"));
    const paths = Array.from(
      { length: MARK_DIRTY_CHUNK_SIZE * 3 },
      (_, i) => `/repo/f${i}`
    );

    const action = await run(paths);

    expect(action.payload).toEqual({
      message: "repository is not the one loaded",
      unmarkedPaths: paths.slice(MARK_DIRTY_CHUNK_SIZE),
    });
  });
});
