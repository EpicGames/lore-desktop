// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it, vi } from "vitest";

import { runDiagnostics } from "./diagnostics";

vi.mock("./captureConsole", () => ({ DEBUG_DUMP_ENABLED: true }));

const graphLayout = {
  nodes: { n1: { branchId: "b1" }, n2: { branchId: "arch" } },
  edges: [],
  branchLanes: { b1: 0, arch: 1 },
};

describe("runDiagnostics branches without labels", () => {
  it("resolves a revealed archived branch by name instead of reporting its id", () => {
    const result = runDiagnostics({
      graphLayout,
      visibleNodeIds: ["n1", "n2"],
      renderedBranchLabels: ["main", "ara"],
      reduxState: {
        branchesSlice: {
          list: { local: [{ id: "b1", name: "main" }], remote: [] },
          archivedBranches: { arch: { id: "arch", name: "ara" } },
        },
      },
    });

    expect(result.branchesWithoutLabels).toEqual([]);
  });

  it("reports the archived branch when its label is not rendered", () => {
    const result = runDiagnostics({
      graphLayout,
      visibleNodeIds: ["n1", "n2"],
      renderedBranchLabels: ["main"],
      reduxState: {
        branchesSlice: {
          list: { local: [{ id: "b1", name: "main" }], remote: [] },
          archivedBranches: { arch: { id: "arch", name: "ara" } },
        },
      },
    });

    expect(result.branchesWithoutLabels).toEqual(["ara"]);
  });
});
