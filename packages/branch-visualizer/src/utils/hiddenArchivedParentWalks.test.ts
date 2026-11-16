// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreBranchLocation } from "@lore-vcs/sdk/types/enums";

import { pendingHiddenArchivedParentWalks } from "./hiddenArchivedParentWalks";

import type { LoreBranchListEntryEventData } from "@lore-vcs/sdk/types/events";

const archived = (
  id: string,
  latest: string,
  forkPoint: string
): LoreBranchListEntryEventData => ({
  location: LoreBranchLocation.REMOTE,
  id,
  name: id,
  category: "default",
  latest,
  stack: [{ branch: "main", revision: forkPoint }],
  creator: "u",
  created: 1,
  isCurrent: false,
  archived: true,
});

const edgeOnly = (branch: string, parent: string) => ({
  parent: [parent, ""],
  metadata: { branch, timestamp: 1 },
});

const loaded = (parent: string) => ({
  parent: [parent, ""],
  metadata: { timestamp: 1 },
});

const inputs = (
  overrides: Partial<Parameters<typeof pendingHiddenArchivedParentWalks>[0]>
) =>
  pendingHiddenArchivedParentWalks({
    hiddenArchivedParents: {},
    archivedBranches: { old: archived("old", "o9", "m1") },
    revealedArchivedBranchIds: [],
    revisions: { local: {}, remote: {} },
    parentResolutionRevisions: {},
    ...overrides,
  });

describe("pendingHiddenArchivedParentWalks", () => {
  it("returns nothing when no hidden merge parent is registered", () => {
    expect(inputs({})).toEqual([]);
  });

  it("walks from the merge parent itself while it is not loaded", () => {
    expect(
      inputs({
        hiddenArchivedParents: {
          old: [{ revisionId: "o5", onlyLocal: true, onlyRemote: false }],
        },
      })
    ).toEqual([
      { branchId: "old", revisionId: "o5", onlyLocal: true, onlyRemote: false },
    ]);
  });

  it("continues from the oldest edge-only revision of the parent's chain", () => {
    expect(
      inputs({
        hiddenArchivedParents: {
          old: [{ revisionId: "o5", onlyRemote: true }],
        },
        parentResolutionRevisions: {
          o5: edgeOnly("old", "o4"),
          o4: edgeOnly("old", "o3"),
        },
      })
    ).toEqual([
      {
        branchId: "old",
        revisionId: "o4",
        onlyLocal: undefined,
        onlyRemote: true,
      },
    ]);
  });

  it("stops once the chain reaches the fork point", () => {
    expect(
      inputs({
        hiddenArchivedParents: {
          old: [{ revisionId: "o5", onlyRemote: true }],
        },
        parentResolutionRevisions: {
          o5: edgeOnly("old", "o4"),
          o4: edgeOnly("old", "m1"),
        },
      })
    ).toEqual([]);
  });

  it("walks every merge parent whose chain is still open when the parents are not yet connected", () => {
    expect(
      inputs({
        hiddenArchivedParents: {
          old: [
            { revisionId: "o2", onlyRemote: true },
            { revisionId: "o7", onlyRemote: true },
          ],
        },
        parentResolutionRevisions: {
          o2: edgeOnly("old", "o1"),
          o7: edgeOnly("old", "o6"),
        },
      }).map((walk) => walk.revisionId)
    ).toEqual(["o2", "o7"]);
  });

  it("walks a converged pair of merge parents once, from the shared frontier", () => {
    expect(
      inputs({
        hiddenArchivedParents: {
          old: [
            { revisionId: "o2", onlyRemote: true },
            { revisionId: "o4", onlyRemote: true },
          ],
        },
        parentResolutionRevisions: {
          o4: edgeOnly("old", "o3"),
          o3: edgeOnly("old", "o2"),
          o2: edgeOnly("old", "o1"),
        },
      }).map((walk) => walk.revisionId)
    ).toEqual(["o2"]);
  });

  it("does not report the older parent complete while the newer parent's chain has a gap above it", () => {
    expect(
      inputs({
        hiddenArchivedParents: {
          old: [
            { revisionId: "o2", onlyRemote: true },
            { revisionId: "o7", onlyRemote: true },
          ],
        },
        parentResolutionRevisions: {
          o2: edgeOnly("old", "o1"),
          o1: edgeOnly("old", "m1"),
          o7: edgeOnly("old", "o6"),
        },
      }).map((walk) => walk.revisionId)
    ).toEqual(["o7"]);
  });

  it("counts revisions already in the lane store toward the chain", () => {
    expect(
      inputs({
        hiddenArchivedParents: {
          old: [{ revisionId: "o5", onlyRemote: true }],
        },
        revisions: {
          local: {},
          remote: { old: { o4: loaded("m1") } },
        },
        parentResolutionRevisions: { o5: edgeOnly("old", "o4") },
      })
    ).toEqual([]);
  });

  it("leaves a revealed branch to its lane and skips a branch without archived metadata", () => {
    expect(
      inputs({
        hiddenArchivedParents: {
          old: [{ revisionId: "o5", onlyRemote: true }],
          unknown: [{ revisionId: "u1", onlyRemote: true }],
        },
        revealedArchivedBranchIds: ["old"],
      })
    ).toEqual([]);
  });
});
