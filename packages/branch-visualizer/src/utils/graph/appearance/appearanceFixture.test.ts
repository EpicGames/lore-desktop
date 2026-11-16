// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { buildAppearanceFixture } from "./appearanceFixture";
import { GraphNodeType } from "../../../types/types";

describe("appearanceFixture", () => {
  const fixture = buildAppearanceFixture();
  const { layout, layoutSwapped, labels, cases, expected } = fixture;

  it("the fixture contains one element per named case, including a floating label for every multi-revision branch; layoutSwapped exchanges the lanes of feature-t and feature-u, keeps every other lane and keeps every node's x", () => {
    const edgeIds = new Set(layout.edges.map((edge) => edge.id));
    for (const edgeId of Object.values(cases.edges)) {
      expect(edgeIds.has(edgeId), edgeId).toBe(true);
      expect(expected.edges[edgeId], edgeId).toBeDefined();
    }
    for (const nodeId of Object.values(cases.nodes)) {
      expect(layout.nodes[nodeId], nodeId).toBeDefined();
      expect(expected.nodes[nodeId], nodeId).toBeDefined();
    }
    const labelKeys = new Set(
      labels.map((label) => `${label.branchId}:${label.leftNodeId}`)
    );
    for (const labelKey of Object.values(cases.labels)) {
      expect(labelKeys.has(labelKey), labelKey).toBe(true);
      expect(expected.labels[labelKey], labelKey).toBeDefined();
    }
    for (const nodeId of [
      cases.permanentLabel,
      cases.permanentLabelArchived,
      cases.permanentLabelPendingCreator,
    ]) {
      expect(layout.nodes[nodeId]?.type, nodeId).toBe(
        GraphNodeType.BRANCH_LABEL
      );
      expect(expected.labels[nodeId], nodeId).toBeDefined();
    }

    const revisionCountByBranch: Record<string, number> = Object.create(null);
    for (const node of Object.values(layout.nodes)) {
      if (node.type === GraphNodeType.REVISION) {
        revisionCountByBranch[node.branchId] =
          (revisionCountByBranch[node.branchId] ?? 0) + 1;
      }
    }
    const multiRevisionBranches = Object.keys(revisionCountByBranch).filter(
      (branchId) => revisionCountByBranch[branchId] > 1
    );
    expect(multiRevisionBranches.sort()).toEqual([
      "feature-t",
      "main",
      "old-archived",
      "personal-archived-other",
      "personal-me",
      "personal-other",
    ]);
    for (const branchId of multiRevisionBranches) {
      expect(
        labels.some((label) => label.branchId === branchId),
        branchId
      ).toBe(true);
    }
    expect(layout.nodes["label:feature-t"]?.type).toBe(
      GraphNodeType.BRANCH_LABEL
    );
    expect(
      layout.archiveIcons.map((icon) => [
        icon.branchPointRevisionId,
        icon.anchorBranchId,
        icon.branchIds,
      ])
    ).toEqual([
      ["r1", "main", ["personal-archived-other", "old-archived"]],
      ["r2", "main", ["hidden-x"]],
    ]);

    expect(layoutSwapped.branchLanes["feature-t"]).toBe(
      layout.branchLanes["feature-u"]
    );
    expect(layoutSwapped.branchLanes["feature-u"]).toBe(
      layout.branchLanes["feature-t"]
    );
    expect(layout.branchLanes["feature-t"]).not.toBe(
      layout.branchLanes["feature-u"]
    );
    for (const branchId of Object.keys(layout.branchLanes)) {
      if (branchId === "feature-t" || branchId === "feature-u") continue;
      expect(layoutSwapped.branchLanes[branchId], branchId).toBe(
        layout.branchLanes[branchId]
      );
    }
    expect(Object.keys(layoutSwapped.nodes).sort()).toEqual(
      Object.keys(layout.nodes).sort()
    );
    for (const node of Object.values(layout.nodes)) {
      expect(layoutSwapped.nodes[node.id].x, node.id).toBe(node.x);
    }
  });
});
