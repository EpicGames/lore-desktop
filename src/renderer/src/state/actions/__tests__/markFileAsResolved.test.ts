// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { ConflictResolutionSide } from "@shared/conflicts";
import { describe, expect, it, vi } from "vitest";

import { setConflictResolution } from "../../slices/submitFlowSlice";
import { markFileAsResolved } from "../markFileAsResolved";

import type { RootState } from "../../store";

function runThunk(submitFlow: Record<string, unknown>) {
  const dispatch = vi.fn();
  const getState = () => ({ submitFlow }) as unknown as RootState;
  return {
    dispatch,
    result: markFileAsResolved({
      repositoryId: "repo-1",
      filePath: "a.txt",
    })(dispatch, getState, undefined),
  };
}

const resolvedManually = setConflictResolution({
  repositoryId: "repo-1",
  filePath: "a.txt",
  resolution: ConflictResolutionSide.MANUAL,
});

describe("markFileAsResolved", () => {
  // A current-deleted conflict is initialised with no backed-up content, so
  // the disk-reread path can't run — without this the thunk no-ops and the
  // Result panel stays stale after an external resolve.
  it("records a manual resolution for an initialised markerless conflict", async () => {
    const { dispatch, result } = runThunk({
      conflictOriginalContents: {},
      conflictInitialized: { "repo-1": { "a.txt": true } },
    });
    await result;

    expect(dispatch).toHaveBeenCalledWith(resolvedManually);
  });

  it("does nothing for a file whose conflict view was never initialised", async () => {
    const { dispatch, result } = runThunk({
      conflictOriginalContents: {},
      conflictInitialized: {},
    });
    await result;

    expect(dispatch).not.toHaveBeenCalledWith(resolvedManually);
  });
});
