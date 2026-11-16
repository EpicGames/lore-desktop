// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, it, expect } from "vitest";

import { selectMissingRevisions } from "./selectMissingRevisions";

import type { IRevisionData } from "../slices/revisionsSlice";

const createRevision = (
  overrides: Partial<IRevisionData> & { revision: string; branch: string }
): IRevisionData => {
  const { branch, ...rest } = overrides;
  return {
    revisionNumber: 1,
    parent: ["", ""],
    metadata: {
      branch,
      timestamp: 1000,
      message: "test",
      "committed-by": "",
      "reviewed-by": "",
      "created-by": "",
      "merged-by": "",
      "change-request": "",
      "status-checks": "",
    },
    ...rest,
  } as IRevisionData;
};

describe("selectMissingRevisions", () => {
  const resultFunc = selectMissingRevisions.resultFunc;

  it("returns empty object when revisions not fully loaded", () => {
    const revisionsById = {
      "rev-1": createRevision({
        revision: "rev-1",
        branch: "branch-1",
        parent: ["", "missing-parent"],
      }),
    };

    const result = resultFunc(false, revisionsById, {}, {});
    expect(result).toEqual({});
  });

  it("returns empty object when no revisions have cross-branch parents", () => {
    const revisionsById = {
      "rev-1": createRevision({
        revision: "rev-1",
        branch: "branch-1",
        parent: ["local-parent", ""],
      }),
    };

    const result = resultFunc(true, revisionsById, {}, {});
    expect(result).toEqual({});
  });

  it("returns empty object when cross-branch parent is all zeros", () => {
    const revisionsById = {
      "rev-1": createRevision({
        revision: "rev-1",
        branch: "branch-1",
        parent: ["", "0000000000000000"],
      }),
    };

    const result = resultFunc(true, revisionsById, {}, {});
    expect(result).toEqual({});
  });

  it("identifies missing cross-branch parent", () => {
    const revisionsById = {
      "rev-1": createRevision({
        revision: "rev-1",
        branch: "branch-1",
        parent: ["", "missing-parent-id"],
      }),
    };

    const result = resultFunc(true, revisionsById, {}, {});
    expect(result).toEqual({ "missing-parent-id": "rev-1" });
  });

  it("excludes cross-branch parent that exists in revisionsById", () => {
    const revisionsById = {
      "rev-1": createRevision({
        revision: "rev-1",
        branch: "branch-1",
        parent: ["", "rev-2"],
      }),
      "rev-2": createRevision({
        revision: "rev-2",
        branch: "branch-2",
      }),
    };

    const result = resultFunc(true, revisionsById, {}, {});
    expect(result).toEqual({});
  });

  it("excludes cross-branch parent that is currently loading", () => {
    const revisionsById = {
      "rev-1": createRevision({
        revision: "rev-1",
        branch: "branch-1",
        parent: ["", "loading-parent"],
      }),
    };
    const loadingState = { "loading-parent": "loading" as const };

    const result = resultFunc(true, revisionsById, {}, loadingState);
    expect(result).toEqual({});
  });

  it("deduplicates missing parents referenced by multiple revisions", () => {
    const revisionsById = {
      "rev-1": createRevision({
        revision: "rev-1",
        branch: "branch-1",
        parent: ["", "missing-parent"],
      }),
      "rev-2": createRevision({
        revision: "rev-2",
        branch: "branch-1",
        parent: ["rev-1", "missing-parent"],
      }),
    };

    const result = resultFunc(true, revisionsById, {}, {});
    expect(Object.keys(result)).toHaveLength(1);
    expect(result["missing-parent"]).toBeDefined();
  });

  it("identifies multiple different missing parents", () => {
    const revisionsById = {
      "rev-1": createRevision({
        revision: "rev-1",
        branch: "branch-1",
        parent: ["", "missing-1"],
      }),
      "rev-2": createRevision({
        revision: "rev-2",
        branch: "branch-1",
        parent: ["rev-1", "missing-2"],
      }),
    };

    const result = resultFunc(true, revisionsById, {}, {});
    expect(Object.keys(result)).toHaveLength(2);
    expect(result["missing-1"]).toBe("rev-1");
    expect(result["missing-2"]).toBe("rev-2");
  });

  it("handles mixed scenarios correctly", () => {
    const revisionsById = {
      "rev-1": createRevision({
        revision: "rev-1",
        branch: "branch-1",
        parent: ["", "missing-parent"],
      }),
      "rev-2": createRevision({
        revision: "rev-2",
        branch: "branch-1",
        parent: ["rev-1", "existing-parent"],
      }),
      "existing-parent": createRevision({
        revision: "existing-parent",
        branch: "branch-2",
      }),
      "rev-3": createRevision({
        revision: "rev-3",
        branch: "branch-1",
        parent: ["rev-2", "loading-parent"],
      }),
      "rev-4": createRevision({
        revision: "rev-4",
        branch: "branch-1",
        parent: ["rev-3", ""],
      }),
    };
    const loadingState = { "loading-parent": "loading" as const };

    const result = resultFunc(true, revisionsById, {}, loadingState);
    expect(Object.keys(result)).toHaveLength(1);
    expect(result["missing-parent"]).toBe("rev-1");
  });

  // Models the editor's personal-bridge case: an active branch's
  // merge revision points at a revision on a personal bridge; the bridge's
  // revision points at a revision on the archived source. The walk must recurse
  // through the bridge to surface the archived source as missing.
  it("recurses through parentResolutionRevisions to discover archived sources behind a personal bridge", () => {
    const revisionsById = {
      "y-merge": createRevision({
        revision: "y-merge",
        branch: "active-Y",
        parent: ["y-prev", "bridge-tip"],
      }),
    };
    const parentResolutionRevisions = {
      "bridge-tip": createRevision({
        revision: "bridge-tip",
        branch: "personal-bridge",
        parent: ["bridge-prev", "archived-tip"],
      }),
    };

    const result = resultFunc(
      true,
      revisionsById,
      parentResolutionRevisions,
      {}
    );
    expect(result).toEqual({ "archived-tip": "bridge-tip" });
  });

  it("excludes parents already present in parentResolutionRevisions", () => {
    const revisionsById = {
      "y-merge": createRevision({
        revision: "y-merge",
        branch: "active-Y",
        parent: ["y-prev", "bridge-tip"],
      }),
    };
    const parentResolutionRevisions = {
      "bridge-tip": createRevision({
        revision: "bridge-tip",
        branch: "personal-bridge",
      }),
    };

    const result = resultFunc(
      true,
      revisionsById,
      parentResolutionRevisions,
      {}
    );
    expect(result).toEqual({});
  });
});
