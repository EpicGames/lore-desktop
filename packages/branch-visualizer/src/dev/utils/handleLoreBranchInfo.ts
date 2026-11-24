// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag } from "@lore-vcs/sdk/types/enums";

import { getActiveFixture } from "./fixtures/registry.js";
import { send, sendComplete } from "./mockBridge";

interface ILoreBranchInfoCommandArgs {
  Branch?: string;
  Remote?: boolean;
}

const ZEROS = "00000000000000000000000000000000";
const LORE_NOT_FOUND = 79;

export const handleLoreBranchInfo = (correlationId: string, args: string) => {
  const { branches: mockBranches } = getActiveFixture();
  const parsed = JSON.parse(args || "{}") as ILoreBranchInfoCommandArgs;
  const branchId = parsed.Branch;
  if (!branchId) {
    sendComplete(correlationId, 1);
    return;
  }

  const branch = mockBranches[branchId];
  if (parsed.Remote && (!branch || !branch.latestRemote)) {
    send(correlationId, {
      tag: LoreEventTag.ERROR,
      tagName: "error",
      data: { errorType: LORE_NOT_FOUND, errorInner: "Not found" },
    } as Parameters<typeof send>[1]);
    return;
  }
  if (branch) {
    send(correlationId, {
      tag: LoreEventTag.BRANCH_INFO,
      tagName: "branchInfo",
      data: {
        id: branch.id,
        name: branch.name,
        category: branch.category,
        latest: parsed.Remote ? ZEROS : branch.latest,
        latestRemote: branch.latestRemote,
        parent: branch.parentId,
        branchPoint: branch.branchPoint,
        creator: branch.createdBy.id,
        created: branch.createdAt,
        stack: branch.parentId
          ? [{ branch: branch.parentId, revision: branch.branchPoint }]
          : [],
        archived: parsed.Remote
          ? !!branch.isRemoteArchived
          : (branch.deleted ?? false),
      },
    });
  }

  sendComplete(correlationId);
};
