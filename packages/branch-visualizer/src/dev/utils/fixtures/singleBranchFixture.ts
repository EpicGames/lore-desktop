// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { mockUsers } from "../mockData.js";
import { generateRevisionChain } from "./generateRevisionChain.js";
import { generateHexId } from "./hexId.js";

import type { IBranch } from "../mockData.js";
import type { IMockFixture } from "./types.js";

const USER_IDS = Object.keys(mockUsers);

export interface ISingleBranchFixtureParams {
  id: string;
  label: string;
  timestampsMsAscending: number[];
  messagePrefix: string;
}

export const singleBranchFixture = ({
  id,
  label,
  timestampsMsAscending,
  messagePrefix,
}: ISingleBranchFixtureParams): IMockFixture => {
  const branchId = generateHexId(`${id}:branch:main`);
  const revisions = generateRevisionChain({
    fixtureId: id,
    branchId,
    timestampsMsAscending,
    userIds: USER_IDS,
    messagePrefix,
  });
  const tip = revisions[revisions.length - 1].id;

  const branch: IBranch = {
    name: "main",
    id: branchId,
    parentId: "",
    category: "",
    latest: tip,
    latestRemote: tip,
    branchPoint: "",
    createdAt: revisions[0].createdAt,
    createdBy: { id: USER_IDS[0] },
    isCurrent: true,
    currentRevisionOverride: tip,
  };

  return {
    id,
    label,
    branches: { [branch.id]: branch },
    revisions: Object.fromEntries(revisions.map((rev) => [rev.id, rev])),
    users: mockUsers,
  };
};
