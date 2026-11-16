// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { generateHexId } from "./hexId.js";

import type { IRevision } from "../mockData.js";

export const ROOT_PARENT_ID = "0".repeat(64);

export interface IGenerateRevisionChainParams {
  fixtureId: string;
  branchId: string;
  timestampsMsAscending: number[];
  userIds: string[];
  parentIdSelf?: string;
  messagePrefix?: string;
  startNumber?: number;
}

export const generateRevisionChain = ({
  fixtureId,
  branchId,
  timestampsMsAscending,
  userIds,
  parentIdSelf = ROOT_PARENT_ID,
  messagePrefix = "Commit",
  startNumber = 1,
}: IGenerateRevisionChainParams): IRevision[] => {
  let parent = parentIdSelf;
  return timestampsMsAscending.map((createdAt, index) => {
    const id = generateHexId(`${fixtureId}:${branchId}:${index}`);
    const revision: IRevision = {
      id,
      branchId,
      message: `${messagePrefix} ${index + 1}`,
      parentIdSelf: parent,
      parentIdMerge: "",
      createdAt,
      createdBy: { id: userIds[index % userIds.length] },
      number: startNumber + index,
    };
    parent = id;
    return revision;
  });
};
