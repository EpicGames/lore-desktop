// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { loreRepositoryCount } from "./loreRepositoryCount";

import type { LoreEvent } from "@lore-vcs/sdk/types/events";
import type { AwaitLoreInvokeOptions } from "@renderer/utils/awaitLoreInvoke";

const REPO_PATH = "/repo";
const REPO_ID = "repo-1";

const countEvent = (directories: number, files: number): LoreEvent =>
  ({
    tag: LoreEventTag.REPOSITORY_STATUS_COUNT,
    data: { directories, files },
  }) as unknown as LoreEvent;

const awaitLoreInvokeMock = vi.fn();

vi.mock("@renderer/utils/awaitLoreInvoke", () => ({
  awaitLoreInvoke: (options: AwaitLoreInvokeOptions<unknown>) =>
    awaitLoreInvokeMock(options),
}));

// Resolve like the real awaitLoreInvoke: replay events through onEvent, then
// resolve with { status: 0 }.
const resolveWith = (events: LoreEvent[]) => {
  awaitLoreInvokeMock.mockImplementation(
    (options: AwaitLoreInvokeOptions<unknown>) => {
      for (const event of events) {
        options.onEvent?.(event);
      }
      return Promise.resolve({ status: 0 });
    }
  );
};

// Reject like the real awaitLoreInvoke does on non-zero status.
const rejectWith = (message: string) => {
  awaitLoreInvokeMock.mockRejectedValue(new Error(message));
};

beforeEach(() => {
  awaitLoreInvokeMock.mockReset();
});

afterEach(() => {
  vi.clearAllMocks();
});

const run = async () => {
  const dispatch = vi.fn();
  const getState = vi.fn();
  return loreRepositoryCount({
    repositoryPath: REPO_PATH,
    repositoryId: REPO_ID,
  })(dispatch, getState, undefined);
};

describe("loreRepositoryCount", () => {
  it("invokes repositoryStatus with count:true and returns the parsed count", async () => {
    resolveWith([countEvent(12, 3456)]);

    const action = await run();

    expect(awaitLoreInvokeMock).toHaveBeenCalledTimes(1);
    const { args } = awaitLoreInvokeMock.mock.calls[0][0];
    expect(args.loreLibCall).toBe("repositoryStatus");
    expect(args.loreLibArgs).toEqual({ count: true });

    expect(loreRepositoryCount.fulfilled.match(action)).toBe(true);
    expect(action.payload).toEqual({
      repositoryPath: REPO_PATH,
      repositoryId: REPO_ID,
      directories: 12,
      files: 3456,
    });
  });

  it("defaults directories/files to 0 when no count event is present", async () => {
    resolveWith([]);

    const action = await run();

    expect(loreRepositoryCount.fulfilled.match(action)).toBe(true);
    expect(action.payload).toEqual({
      repositoryPath: REPO_PATH,
      repositoryId: REPO_ID,
      directories: 0,
      files: 0,
    });
  });

  it("produces a rejected action when the command fails", async () => {
    rejectWith("Error during repository count");

    const action = await run();

    expect(loreRepositoryCount.rejected.match(action)).toBe(true);
    expect(action.error?.message).toBe("Error during repository count");
  });
});
