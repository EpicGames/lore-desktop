// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { shouldFitToCurrentTip } from "./shouldFitToCurrentTip";

describe("shouldFitToCurrentTip", () => {
  it("fits on the first pass of a load cycle", () => {
    expect(
      shouldFitToCurrentTip({
        fittedBranchId: undefined,
        currentBranchId: "branch-a",
        fittedLatest: undefined,
        currentLatest: "rev-1",
        targetNodeId: "rev-1",
      })
    ).toBe(true);
  });

  it("does not refit while the branch tip is unchanged", () => {
    expect(
      shouldFitToCurrentTip({
        fittedBranchId: "branch-a",
        currentBranchId: "branch-a",
        fittedLatest: "rev-1",
        currentLatest: "rev-1",
        targetNodeId: "rev-1",
      })
    ).toBe(false);
  });

  it("waits when latest advanced but its node has not arrived yet", () => {
    expect(
      shouldFitToCurrentTip({
        fittedBranchId: "branch-a",
        currentBranchId: "branch-a",
        fittedLatest: "rev-1",
        currentLatest: "rev-2",
        targetNodeId: "rev-1",
      })
    ).toBe(false);
  });

  it("refits once the node for the new latest has arrived", () => {
    expect(
      shouldFitToCurrentTip({
        fittedBranchId: "branch-a",
        currentBranchId: "branch-a",
        fittedLatest: "rev-1",
        currentLatest: "rev-2",
        targetNodeId: "rev-2",
      })
    ).toBe(true);
  });

  it("fits on a branch switch", () => {
    expect(
      shouldFitToCurrentTip({
        fittedBranchId: "branch-a",
        currentBranchId: "branch-b",
        fittedLatest: "rev-1",
        currentLatest: "rev-9",
        targetNodeId: "rev-9",
      })
    ).toBe(true);
  });
});
