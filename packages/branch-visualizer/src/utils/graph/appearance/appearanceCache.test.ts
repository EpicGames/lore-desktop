// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { vi } from "vitest";

import { createAppearanceCache } from "./appearanceCache";
import { buildAppearanceFixture } from "./appearanceFixture";
import * as edgeAppearance from "./edgeAppearance";
import * as nodeAppearance from "./nodeAppearance";
import { GraphNodeType } from "../../../types/types";

vi.mock("./edgeAppearance", async (importOriginal) => {
  const actual = await importOriginal<typeof edgeAppearance>();
  return {
    ...actual,
    resolveEdgeAppearance: vi.fn(actual.resolveEdgeAppearance),
  };
});
vi.mock("./nodeAppearance", async (importOriginal) => {
  const actual = await importOriginal<typeof nodeAppearance>();
  return {
    ...actual,
    resolveNodeAppearance: vi.fn(actual.resolveNodeAppearance),
  };
});

describe("createAppearanceCache", () => {
  const { layout, appearanceLayout, ctx, cases, expected } =
    buildAppearanceFixture();
  const edgeSpy = vi.mocked(edgeAppearance.resolveEdgeAppearance);
  const nodeSpy = vi.mocked(nodeAppearance.resolveNodeAppearance);

  beforeEach(() => {
    edgeSpy.mockClear();
    nodeSpy.mockClear();
  });

  it("entries are computed on first access only; a label node holds a permanent label appearance", () => {
    const cache = createAppearanceCache(appearanceLayout, ctx);
    expect(edgeSpy).not.toHaveBeenCalled();

    const first = cache.get("edge", cases.edges.trackedSolid);
    const again = cache.get("edge", cases.edges.trackedSolid);
    expect(first?.thickness).toBe(
      expected.edges[cases.edges.trackedSolid].thickness
    );
    expect(again).toBe(first);
    expect(edgeSpy).toHaveBeenCalledTimes(1);

    const r1 = cache.get("node", cases.nodes.trackedRegular);
    cache.get("node", cases.nodes.mainSynced);
    expect(nodeSpy).toHaveBeenCalledTimes(2);
    expect(r1 && "text" in r1 && r1.text).toBe("M");

    const permanent = cache.get("node", cases.permanentLabel);
    expect(layout.nodes[cases.permanentLabel].type).toBe(
      GraphNodeType.BRANCH_LABEL
    );
    expect(
      permanent && "displayedName" in permanent && permanent.displayedName
    ).toBe(expected.labels[cases.permanentLabel].displayedName);
    const archivedPermanent = cache.get("node", cases.permanentLabelArchived);
    expect(
      archivedPermanent &&
        "displayedName" in archivedPermanent &&
        archivedPermanent.displayedName
    ).toBe("archived_old-archived");

    const floating = cache.get("label", cases.labels.revealedArchivedRegular);
    expect(floating?.displayedName).toBe("archived_old-archived");
    expect(floating?.vars["--label-fill"]).toBe(
      expected.labels[cases.labels.revealedArchivedRegular].color
    );
  });

  it("__proto__ and toString ids resolve to null without touching other entries", () => {
    const cache = createAppearanceCache(appearanceLayout, ctx);
    expect(cache.get("edge", "__proto__")).toBeNull();
    expect(cache.get("node", "__proto__")).toBeNull();
    expect(cache.get("label", "__proto__")).toBeNull();
    expect(cache.get("edge", "toString")).toBeNull();
    expect(cache.get("node", "toString")).toBeNull();
    expect(cache.get("label", "toString")).toBeNull();
    expect(cache.get("edge", cases.edges.feature)?.color).toBe(
      expected.edges[cases.edges.feature].color
    );
    expect(cache.get("node", cases.nodes.feature)).not.toBeNull();
  });

  it("exposes only get and holds no snapshot of earlier versions", () => {
    const cache = createAppearanceCache(appearanceLayout, ctx);
    expect(Object.keys(cache)).toEqual(["get"]);
  });
});
