// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { dumpToFixture } from "./dumpToFixture.js";
import {
  getActiveFixture,
  registerFixture,
  setActiveFixtureId,
} from "./registry.js";

import type { IDebugDump } from "../../../debug/createDebugDump";

const ZERO = "0".repeat(64);

const revision = (
  id: string,
  branch: string,
  parentSelf: string,
  parentMerge: string,
  number: number,
  timestamp: number,
  author: string
) => ({
  revision: id,
  revisionNumber: number,
  parent: [parentSelf, parentMerge],
  metadata: {
    branch,
    timestamp,
    message: `msg ${id}`,
    "created-by": author,
    "committed-by": author,
  },
});

const makeDump = (): IDebugDump =>
  ({
    meta: {
      timestamp: "2026-10-22T10:00:00.000Z",
      version: "1.0.0",
      url: "",
      userAgent: "",
    },
    props: { reuseLanes: true },
    redux: {
      branchesSlice: {
        list: {
          local: [
            {
              location: 0,
              id: "main",
              name: "main",
              category: "",
              latest: "m2",
              stack: [],
              creator: "u-me",
              created: 1000,
              isCurrent: false,
            },
            {
              location: 0,
              id: "pers",
              name: "main-pers",
              category: "personal",
              latest: "p1",
              stack: [{ branch: "main", revision: "m1" }],
              creator: "u-me",
              created: 2000,
              isCurrent: true,
            },
          ],
          remote: [
            {
              location: 1,
              id: "main",
              name: "main",
              category: "",
              latest: "m1",
              stack: [],
              creator: "u-me",
              created: 1000,
              isCurrent: false,
            },
          ],
        },
        currentBranchId: "pers",
        archivedBranches: {
          old: {
            location: 1,
            id: "old",
            name: "old",
            category: "",
            latest: "o1",
            stack: [{ branch: "main", revision: "m1" }],
            creator: "u-other",
            created: 1500,
            isCurrent: false,
            archived: true,
          },
        },
        revealedArchivedBranchIds: [],
      },
      revisionsSlice: {
        list: {
          local: {
            main: {
              m1: revision("m1", "main", ZERO, ZERO, 1, 10, "u-me"),
              m2: revision("m2", "main", "m1", "o1", 2, 20, "u-me"),
            },
            pers: { p1: revision("p1", "pers", "m1", ZERO, 3, 30, "u-me") },
          },
          remote: {
            main: { m1: revision("m1", "main", ZERO, ZERO, 1, 10, "u-me") },
          },
        },
        parentResolutionRevisions: {
          o1: revision("o1", "old", "m1", ZERO, 4, 15, "u-other"),
        },
        currentRevision: "p1",
      },
      usersSlice: {
        list: { "u-other": { name: "Other" }, "u-me": { name: "Me" } },
        currentUserId: "u-me",
      },
    },
    viewport: { x: 0, y: 0, scale: 1, width: 0, height: 0 },
    computed: {
      graphLayout: { nodes: {}, edges: [], branchLanes: {} },
      visibleNodeIds: [],
      visibleEdgeKeys: [],
      renderedBranchLabels: [],
    },
    realtime: { recentEvents: [], recentActions: [], pendingRequests: [] },
    console: { errors: [], warnings: [] },
    diagnostics: {
      orphanedEdges: [],
      branchesWithoutLabels: [],
      nodesOutsideViewport: [],
      warnings: [],
    },
  }) as IDebugDump;

describe("dumpToFixture", () => {
  it("a hand-built dump with two listed branches, one archived branch, three listed revisions, one parent-resolution revision and two users converts to IBranch records (the archived one flagged), an IRevision map holding all four revisions, IUser records, the current user and revision, and reuseLanes from props; registerFixture makes the fixture resolvable through setActiveFixtureId", () => {
    const { fixture, reuseLanes } = dumpToFixture(makeDump());

    expect(reuseLanes).toBe(true);

    expect(fixture.branches.main).toEqual({
      id: "main",
      name: "main",
      parentId: "",
      branchPoint: "",
      category: "",
      latest: "m2",
      latestRemote: "m1",
      createdAt: 1000,
      createdBy: { id: "u-me" },
      isCurrent: false,
    });
    expect(fixture.branches.pers).toEqual({
      id: "pers",
      name: "main-pers",
      parentId: "main",
      branchPoint: "m1",
      category: "personal",
      latest: "p1",
      latestRemote: "",
      createdAt: 2000,
      createdBy: { id: "u-me" },
      isCurrent: true,
      currentRevisionOverride: "p1",
    });
    expect(fixture.branches.old).toEqual({
      id: "old",
      name: "old",
      parentId: "main",
      branchPoint: "m1",
      category: "",
      latest: "o1",
      latestRemote: "o1",
      createdAt: 1500,
      createdBy: { id: "u-other" },
      isCurrent: false,
      isArchived: true,
    });
    expect(Object.keys(fixture.branches).sort()).toEqual([
      "main",
      "old",
      "pers",
    ]);

    expect(Object.keys(fixture.revisions).sort()).toEqual([
      "m1",
      "m2",
      "o1",
      "p1",
    ]);
    expect(fixture.revisions.m2).toEqual({
      id: "m2",
      branchId: "main",
      message: "msg m2",
      parentIdSelf: "m1",
      parentIdMerge: "o1",
      createdAt: 20,
      createdBy: { id: "u-me" },
      number: 2,
    });
    expect(fixture.revisions.o1).toEqual({
      id: "o1",
      branchId: "old",
      message: "msg o1",
      parentIdSelf: "m1",
      parentIdMerge: ZERO,
      createdAt: 15,
      createdBy: { id: "u-other" },
      number: 4,
    });

    expect(Object.values(fixture.users)).toEqual([
      { id: "u-me", name: "Me" },
      { id: "u-other", name: "Other" },
    ]);

    registerFixture(fixture);
    setActiveFixtureId(fixture.id);
    expect(getActiveFixture()).toBe(fixture);
  });
});
