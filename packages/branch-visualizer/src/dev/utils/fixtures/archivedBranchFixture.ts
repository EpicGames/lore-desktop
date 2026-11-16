// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type { IBranch, IRevision, IUser } from "../mockData.js";
import type { IMockFixture } from "./types.js";

const ME = "archived-fixture-user";
const T1 = 1_700_000_000;
const T2 = T1 + 1_000;
const T3 = T1 + 2_000;
const MS = 60_000;

const branch = (
  overrides: Partial<IBranch> & { id: string; name: string; latest: string }
): IBranch => ({
  parentId: "",
  branchPoint: "",
  category: "",
  latestRemote: overrides.latest,
  createdAt: T1,
  createdBy: { id: ME },
  isCurrent: false,
  ...overrides,
});

const revision = (
  id: string,
  branchId: string,
  parentIdSelf: string,
  createdAt: number,
  parentIdMerge = "",
  number = 0
): IRevision => ({
  id,
  branchId,
  message: `${branchId} ${id}`,
  parentIdSelf,
  parentIdMerge,
  createdAt,
  createdBy: { id: ME },
  number,
});

const branches: Record<string, IBranch> = {
  main: branch({
    id: "main",
    name: "main",
    latest: "m2",
    createdAt: T1 - 1_000,
    isCurrent: true,
  }),
  "feature-a": branch({
    id: "feature-a",
    name: "feature-a",
    latest: "a2",
    parentId: "main",
    branchPoint: "m1",
    createdAt: T1,
  }),
  "feature-x": branch({
    id: "feature-x",
    name: "feature-x",
    latest: "x2",
    parentId: "main",
    branchPoint: "m1",
    createdAt: T2,
    isArchived: true,
  }),
  "feature-b": branch({
    id: "feature-b",
    name: "feature-b",
    latest: "b2",
    parentId: "main",
    branchPoint: "m2",
    createdAt: T3,
  }),
};

const revisions: Record<string, IRevision> = {
  m1: revision("m1", "main", "", T1 * 1000, "", 1),
  m2: revision("m2", "main", "m1", T1 * 1000 + MS, "", 2),
  a1: revision("a1", "feature-a", "m1", T1 * 1000 + 2 * MS, "", 3),
  a2: revision("a2", "feature-a", "a1", T1 * 1000 + 3 * MS, "", 4),
  x1: revision("x1", "feature-x", "m1", T1 * 1000 + 4 * MS, "", 5),
  x2: revision("x2", "feature-x", "x1", T1 * 1000 + 5 * MS, "", 6),
  b1: revision("b1", "feature-b", "m2", T1 * 1000 + 6 * MS, "", 7),
  b2: revision("b2", "feature-b", "b1", T1 * 1000 + 7 * MS, "x2", 8),
};

const users: Record<string, IUser> = {
  [ME]: { id: ME, name: "Archive Tester" },
};

export const archivedBranchFixture: IMockFixture = {
  id: "archived-branch",
  label: "Archived branch (feature-x hidden, merged into feature-b)",
  branches,
  revisions,
  users,
};
