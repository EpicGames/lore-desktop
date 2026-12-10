// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// A late settle on a closed operation records nothing, so these watch the
// handle itself to prove the timers are really gone.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  BRANCH_EXPLORER_FIRST_READ_GRACE_MS,
  startBranchExplorerReads,
  stopBranchExplorerReads,
} from "../domains/repository";

import type { OperationHandle } from "@renderer/observability/operation";

const fakeOperation = () =>
  ({ settle: vi.fn() }) as unknown as OperationHandle & {
    settle: ReturnType<typeof vi.fn>;
  };

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  stopBranchExplorerReads();
  vi.useRealTimers();
});

describe("Branch Explorer first-read grace", () => {
  it("settles ok once when no read starts", () => {
    const operation = fakeOperation();
    startBranchExplorerReads(operation);

    vi.advanceTimersByTime(BRANCH_EXPLORER_FIRST_READ_GRACE_MS - 1);
    expect(operation.settle).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(operation.settle).toHaveBeenCalledExactlyOnceWith("ok");

    vi.advanceTimersByTime(BRANCH_EXPLORER_FIRST_READ_GRACE_MS * 2);
    expect(operation.settle).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("clears the timer when the page deactivates", () => {
    const operation = fakeOperation();
    startBranchExplorerReads(operation);

    stopBranchExplorerReads();

    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(BRANCH_EXPLORER_FIRST_READ_GRACE_MS * 2);
    expect(operation.settle).not.toHaveBeenCalled();
  });

  it("replaces an earlier open's timer when the page opens again", () => {
    const first = fakeOperation();
    const second = fakeOperation();
    startBranchExplorerReads(first);
    startBranchExplorerReads(second);

    vi.advanceTimersByTime(BRANCH_EXPLORER_FIRST_READ_GRACE_MS);

    expect(first.settle).not.toHaveBeenCalled();
    expect(second.settle).toHaveBeenCalledExactlyOnceWith("ok");
  });
});
