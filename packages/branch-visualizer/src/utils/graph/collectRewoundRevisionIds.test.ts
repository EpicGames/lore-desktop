// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { collectRewoundRevisionIds } from "./collectRewoundRevisionIds";

import type { IRevisionData } from "../../state/slices/revisionsSlice";

const rev = (id: string, parent: string[], branch: string): IRevisionData =>
  ({ revision: id, parent, metadata: { branch } }) as unknown as IRevisionData;

const byId = (...revisions: IRevisionData[]): Record<string, IRevisionData> => {
  const result: Record<string, IRevisionData> = Object.create(null);
  for (const revision of revisions) {
    result[revision.revision] = revision;
  }
  return result;
};

describe("collectRewoundRevisionIds", () => {
  it("Should return an empty set when the tip is the current revision", () => {
    const revisions = byId(rev("tip", ["older"], "b1"), rev("older", [], "b1"));

    expect(collectRewoundRevisionIds("tip", "tip", "b1", revisions)).toEqual(
      new Set()
    );
  });

  it("Should return the tip when the current revision is its parent", () => {
    const revisions = byId(
      rev("tip", ["target"], "b1"),
      rev("target", [], "b1")
    );

    expect(collectRewoundRevisionIds("tip", "target", "b1", revisions)).toEqual(
      new Set(["tip"])
    );
  });

  it("Should return the tip and intermediates but not the target", () => {
    const revisions = byId(
      rev("tip", ["mid2"], "b1"),
      rev("mid2", ["mid1"], "b1"),
      rev("mid1", ["target"], "b1"),
      rev("target", [], "b1")
    );

    expect(collectRewoundRevisionIds("tip", "target", "b1", revisions)).toEqual(
      new Set(["tip", "mid2", "mid1"])
    );
  });

  it("Should walk to the oldest loaded revision when the target is not loaded", () => {
    const revisions = byId(
      rev("tip", ["mid"], "b1"),
      rev("mid", ["unloaded"], "b1")
    );

    expect(
      collectRewoundRevisionIds("tip", "unloaded", "b1", revisions)
    ).toEqual(new Set(["tip", "mid"]));
  });

  it("Should stop at a revision on another branch and exclude it", () => {
    const revisions = byId(
      rev("tip", ["mid"], "b1"),
      rev("mid", ["forkPoint"], "b1"),
      rev("forkPoint", [], "b2")
    );

    expect(collectRewoundRevisionIds("tip", "target", "b1", revisions)).toEqual(
      new Set(["tip", "mid"])
    );
  });

  it("Should return an empty set when the tip is not loaded", () => {
    const revisions = byId(rev("other", [], "b1"));

    expect(
      collectRewoundRevisionIds("missingTip", "target", "b1", revisions)
    ).toEqual(new Set());
  });

  it("Should return an empty set when the tip is undefined", () => {
    const revisions = byId(rev("tip", [], "b1"));

    expect(
      collectRewoundRevisionIds(undefined, "target", "b1", revisions)
    ).toEqual(new Set());
  });

  it("Should return an empty set when there is no current revision", () => {
    const revisions = byId(rev("tip", ["older"], "b1"), rev("older", [], "b1"));

    expect(collectRewoundRevisionIds("tip", null, "b1", revisions)).toEqual(
      new Set()
    );
  });

  it("Should follow only the first parent of a merge revision", () => {
    const revisions = byId(
      rev("tip", ["mid", "mergedIn"], "b1"),
      rev("mid", ["target"], "b1"),
      rev("target", [], "b1"),
      rev("mergedIn", [], "b2")
    );

    expect(collectRewoundRevisionIds("tip", "target", "b1", revisions)).toEqual(
      new Set(["tip", "mid"])
    );
  });

  it("Should terminate when the first-parent chain contains a cycle", () => {
    const revisions = byId(
      rev("tip", ["loopA"], "b1"),
      rev("loopA", ["loopB"], "b1"),
      rev("loopB", ["loopA"], "b1")
    );

    expect(collectRewoundRevisionIds("tip", "target", "b1", revisions)).toEqual(
      new Set(["tip", "loopA", "loopB"])
    );
  });
});
