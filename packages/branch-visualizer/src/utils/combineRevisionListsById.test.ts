// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { combineRevisionsById } from "./combineRevisionListsById";

import type { IRevisionData } from "../state/slices/revisionsSlice";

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

describe("combineRevisionsById", () => {
  it("returns empty object when no revisions exist", () => {
    const revisions = { local: {}, remote: {} };
    const result = combineRevisionsById(revisions);
    expect(result).toEqual({});
  });

  it("combines local revisions from single branch", () => {
    const rev1 = createRevision({ revision: "rev-1", branch: "b1" });
    const revisions = {
      local: { b1: { "rev-1": rev1 } },
      remote: {},
    };
    const result = combineRevisionsById(revisions);
    expect(Object.keys(result)).toHaveLength(1);
    expect(result["rev-1"]).toBeDefined();
  });

  it("combines remote revisions from single branch", () => {
    const rev1 = createRevision({ revision: "rev-1", branch: "b1" });
    const revisions = {
      local: {},
      remote: { b1: { "rev-1": rev1 } },
    };
    const result = combineRevisionsById(revisions);
    expect(Object.keys(result)).toHaveLength(1);
    expect(result["rev-1"]).toBeDefined();
  });

  it("combines revisions from multiple branches", () => {
    const rev1 = createRevision({ revision: "rev-1", branch: "b1" });
    const rev2 = createRevision({ revision: "rev-2", branch: "b2" });
    const revisions = {
      local: { b1: { "rev-1": rev1 }, b2: { "rev-2": rev2 } },
      remote: {},
    };
    const result = combineRevisionsById(revisions);
    expect(Object.keys(result)).toHaveLength(2);
    expect(result["rev-1"]).toBeDefined();
    expect(result["rev-2"]).toBeDefined();
  });

  it("combines local and remote revisions", () => {
    const localRev = createRevision({ revision: "local-1", branch: "b1" });
    const remoteRev = createRevision({ revision: "remote-1", branch: "b1" });
    const revisions = {
      local: { b1: { "local-1": localRev } },
      remote: { b1: { "remote-1": remoteRev } },
    };
    const result = combineRevisionsById(revisions);
    expect(Object.keys(result)).toHaveLength(2);
    expect(result["local-1"]).toBeDefined();
    expect(result["remote-1"]).toBeDefined();
  });

  it("deduplicates revisions with same id", () => {
    const localRev = createRevision({
      revision: "rev-1",
      branch: "b1",
      revisionNumber: 1,
    });
    const remoteRev = createRevision({
      revision: "rev-1",
      branch: "b1",
      revisionNumber: 2,
    });
    const revisions = {
      local: { b1: { "rev-1": localRev } },
      remote: { b1: { "rev-1": remoteRev } },
    };
    const result = combineRevisionsById(revisions);
    expect(Object.keys(result)).toHaveLength(1);
    expect(result["rev-1"].revisionNumber).toBe(1);
  });

  it("handles empty branch revision maps", () => {
    const revisions = {
      local: { b1: {} },
      remote: { b2: {} },
    };
    const result = combineRevisionsById(revisions);
    expect(result).toEqual({});
  });

  it("skips undefined branch revision maps", () => {
    const rev1 = createRevision({ revision: "rev-1", branch: "b1" });
    const revisions = {
      local: { b1: { "rev-1": rev1 } },
      remote: {},
    };
    const result = combineRevisionsById(revisions);
    expect(Object.keys(result)).toHaveLength(1);
  });

  it("handles multiple revisions per branch", () => {
    const rev1 = createRevision({ revision: "rev-1", branch: "b1" });
    const rev2 = createRevision({ revision: "rev-2", branch: "b1" });
    const rev3 = createRevision({ revision: "rev-3", branch: "b1" });
    const revisions = {
      local: { b1: { "rev-1": rev1, "rev-2": rev2, "rev-3": rev3 } },
      remote: {},
    };
    const result = combineRevisionsById(revisions);
    expect(Object.keys(result)).toHaveLength(3);
  });
});
