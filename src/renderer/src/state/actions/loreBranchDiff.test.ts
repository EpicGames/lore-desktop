// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from "vitest";

import { loreBranchDiff } from "./loreBranchDiff";

import type { AwaitLoreInvokeOptions } from "@renderer/utils/awaitLoreInvoke";

const awaitLoreInvokeMock = vi.fn();
vi.mock("@renderer/utils/awaitLoreInvoke", () => ({
  awaitLoreInvoke: (options: AwaitLoreInvokeOptions<unknown>) =>
    awaitLoreInvokeMock(options),
}));

beforeEach(() => {
  awaitLoreInvokeMock.mockReset();
});

describe("loreBranchDiff", () => {
  it("hands its abort signal to the Lore call, so aborting stops the diff", async () => {
    let signal: AbortSignal | undefined;
    awaitLoreInvokeMock.mockImplementation(
      (options: AwaitLoreInvokeOptions<unknown>) => {
        signal = options.signal;
        return new Promise((_, reject) =>
          options.signal?.addEventListener("abort", () =>
            reject(Object.assign(new Error("Aborted"), { name: "AbortError" }))
          )
        );
      }
    );

    const promise = loreBranchDiff({
      repositoryId: "repo-1",
      repositoryPath: "/repo",
      source: "feature",
      target: "main",
    })(vi.fn(), vi.fn(), undefined);
    promise.abort();
    const action = await promise;

    expect(signal?.aborted).toBe(true);
    expect(loreBranchDiff.rejected.match(action)).toBe(true);
  });
});
