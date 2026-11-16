// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { mockUsers } from "../mockData.js";
import { DAY_MS, localTimestamp } from "./commitSchedule.js";
import {
  generateRevisionChain,
  ROOT_PARENT_ID,
} from "./generateRevisionChain.js";
import { generateHexId } from "./hexId.js";
import { mulberry32 } from "./random.js";

import type { IBranch, IRevision } from "../mockData.js";
import type { IMockFixture } from "./types.js";

const FIXTURE_ID = "dense-multi-year";
const USER_IDS = Object.keys(mockUsers);
const MAIN_BRANCH_ID = generateHexId(`${FIXTURE_ID}:branch:main`);

const START_MS = localTimestamp(2022, 1, 1, 9);
const END_MS = localTimestamp(2024, 12, 31, 9);
const COMMITS_PER_DAY = 2;
const FEATURE_BRANCH_COUNT = 4;
const FEATURE_BRANCH_COMMITS = 150;

// Jitter can push a commit past the next day's, and the revision chain needs
// strictly ascending timestamps.
const buildMainTimestamps = (): number[] => {
  const rng = mulberry32(20220101);
  const timestamps: number[] = [];
  for (let day = START_MS; day <= END_MS; day += DAY_MS) {
    for (let i = 0; i < COMMITS_PER_DAY; i += 1) {
      const jitterMs = Math.floor(rng() * DAY_MS);
      timestamps.push(day + jitterMs);
    }
  }
  return timestamps.sort((a, b) => a - b);
};

const buildFeatureBranch = (
  index: number,
  mainRevisions: IRevision[]
): { branch: IBranch; revisions: IRevision[] } => {
  const forkIndex = Math.floor(mainRevisions.length * (0.2 + index * 0.2));
  const forkRevision = mainRevisions[forkIndex];
  const branchId = generateHexId(`${FIXTURE_ID}:branch:feature-${index}`);
  const rng = mulberry32(30000 + index);

  const timestamps: number[] = [];
  let cursor = forkRevision.createdAt;
  for (let i = 0; i < FEATURE_BRANCH_COMMITS; i += 1) {
    cursor += DAY_MS * (1 + Math.floor(rng() * 2));
    timestamps.push(cursor);
  }

  const revisions = generateRevisionChain({
    fixtureId: FIXTURE_ID,
    branchId,
    timestampsMsAscending: timestamps,
    userIds: USER_IDS,
    parentIdSelf: forkRevision.id,
    messagePrefix: `Feature ${index} commit`,
  });

  const branch: IBranch = {
    name: `dense-feature-${index}`,
    id: branchId,
    parentId: MAIN_BRANCH_ID,
    category: "",
    latest: revisions[revisions.length - 1].id,
    latestRemote: revisions[revisions.length - 1].id,
    branchPoint: forkRevision.id,
    createdAt: forkRevision.createdAt,
    createdBy: { id: USER_IDS[index % USER_IDS.length] },
    isCurrent: false,
  };

  return { branch, revisions };
};

const mainRevisions = generateRevisionChain({
  fixtureId: FIXTURE_ID,
  branchId: MAIN_BRANCH_ID,
  timestampsMsAscending: buildMainTimestamps(),
  userIds: USER_IDS,
  parentIdSelf: ROOT_PARENT_ID,
  messagePrefix: "Main commit",
});

const mainBranch: IBranch = {
  name: "main",
  id: MAIN_BRANCH_ID,
  parentId: "",
  category: "",
  latest: mainRevisions[mainRevisions.length - 1].id,
  latestRemote: mainRevisions[mainRevisions.length - 1].id,
  branchPoint: "",
  createdAt: mainRevisions[0].createdAt,
  createdBy: { id: USER_IDS[0] },
  isCurrent: true,
  currentRevisionOverride: mainRevisions[mainRevisions.length - 1].id,
};

const featureBranches = Array.from(
  { length: FEATURE_BRANCH_COUNT },
  (_, index) => buildFeatureBranch(index, mainRevisions)
);

const branches: Record<string, IBranch> = {
  [mainBranch.id]: mainBranch,
};
const revisions: Record<string, IRevision> = {};
for (const rev of mainRevisions) {
  revisions[rev.id] = rev;
}
for (const { branch, revisions: branchRevisions } of featureBranches) {
  branches[branch.id] = branch;
  for (const rev of branchRevisions) {
    revisions[rev.id] = rev;
  }
}

export const denseMultiYearFixture: IMockFixture = {
  id: FIXTURE_ID,
  label: "Dense multi-year (perf/scale)",
  branches,
  revisions,
  users: mockUsers,
};
