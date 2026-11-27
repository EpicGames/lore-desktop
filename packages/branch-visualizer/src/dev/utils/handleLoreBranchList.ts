// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreBranchLocation, LoreEventTag } from "@lore-vcs/sdk/types/enums";

import { getActiveFixture } from "./fixtures/registry.js";
import { send, sendComplete, sendEnd, sendPlatformEvent } from "./mockBridge";
import { PlatformEventTag } from "../../types/platformEvents";
import { correlationId } from "../../utils/correlationId";

export const handleLoreBranchList = (commandId: string, args = "") => {
  const { branches: mockBranches } = getActiveFixture();
  const scope = JSON.parse(args || "{}") as {
    Local?: boolean;
    Remote?: boolean;
  };
  const wantLocal = !scope.Remote || !!scope.Local;
  const wantRemote = !scope.Local || !!scope.Remote;
  const syncedArchived = Object.values(mockBranches).find(
    (branch) => branch.isArchived && branch.isCurrent
  );
  if (wantLocal) {
    // Local branches
    send(commandId, {
      tag: LoreEventTag.BRANCH_LIST_BEGIN,
      tagName: "branchListBegin",
      data: { location: LoreBranchLocation.LOCAL },
    });

    let localCount = 0;
    for (const branch of Object.values(mockBranches)) {
      if (branch.isArchived) continue;
      if (branch.latest) {
        const entry = {
          location: LoreBranchLocation.LOCAL,
          id: branch.id,
          name: branch.name,
          category: branch.category,
          latest: branch.latest,
          stack: branch.parentId
            ? [{ branch: branch.parentId, revision: branch.branchPoint }]
            : [],
          creator: branch.createdBy.id,
          created: branch.createdAt,
          isCurrent: branch.isCurrent,
          archived: false,
        };
        send(commandId, {
          tag: LoreEventTag.BRANCH_LIST_ENTRY,
          tagName: "branchListEntry",
          data: entry,
        });
        localCount = localCount + 1;
      }
    }

    send(commandId, {
      tag: LoreEventTag.BRANCH_LIST_END,
      tagName: "branchListEnd",
      data: { location: LoreBranchLocation.LOCAL, count: localCount },
    });
    sendComplete(commandId);
    sendEnd(commandId);
  }

  if (wantRemote) {
    // Remote branches
    send(commandId, {
      tag: LoreEventTag.BRANCH_LIST_BEGIN,
      tagName: "branchListBegin",
      data: { location: LoreBranchLocation.REMOTE },
    });

    let remoteCount = 0;
    for (const branch of Object.values(mockBranches)) {
      if (branch.isArchived) continue;
      if (branch.isRemoteArchived) continue;
      if (branch.latestRemote) {
        const entry = {
          location: LoreBranchLocation.REMOTE,
          id: branch.id,
          name: branch.name,
          category: branch.category,
          latestRemote: branch.latestRemote,
          latest: branch.latestRemote,
          stack: branch.parentId
            ? [{ branch: branch.parentId, revision: branch.branchPoint }]
            : [],
          creator: branch.createdBy.id,
          created: branch.createdAt,
          isCurrent: false,
          archived: false,
        };
        send(commandId, {
          tag: LoreEventTag.BRANCH_LIST_ENTRY,
          tagName: "branchListEntry",
          data: entry,
        });

        remoteCount++;
      }
    }

    send(commandId, {
      tag: LoreEventTag.BRANCH_LIST_END,
      tagName: "branchListEnd",
      data: { location: LoreBranchLocation.REMOTE, count: remoteCount },
    });
    sendComplete(commandId);
    sendEnd(commandId);
  }

  if (wantLocal) sendSyncedArchivedSwitch(syncedArchived);
};

const sendSyncedArchivedSwitch = (
  syncedArchived:
    | ReturnType<typeof getActiveFixture>["branches"][string]
    | undefined
) => {
  if (!syncedArchived) return;
  sendPlatformEvent(correlationId(), {
    tagName: PlatformEventTag.BRANCH_SWITCHED,
    data: {
      branchId: syncedArchived.id,
      revisionId:
        syncedArchived.currentRevisionOverride || syncedArchived.latest,
    },
  });
};
