// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag, LoreMetadataType } from "@lore-vcs/sdk/types/enums";

import { getActiveFixture } from "./fixtures/registry.js";
import { send, sendComplete, sendEnd } from "./mockBridge";

interface ILoreRevisionInfoCommandArgs {
  Revision?: string;
}

export const handleLoreRevisionInfo = (correlationId: string, args = "") => {
  const { branches: mockBranches, revisions: mockRevisions } =
    getActiveFixture();
  const { Revision } = JSON.parse(args || "{}") as ILoreRevisionInfoCommandArgs;
  const probed = Revision ? mockRevisions[Revision] : undefined;

  if (probed) {
    send(correlationId, {
      tag: LoreEventTag.REVISION_INFO,
      tagName: "revisionInfo",
      data: {
        repository: "",
        revision: probed.id,
        revisionNumber: probed.number,
        parent: [probed.parentIdSelf, probed.parentIdMerge],
      },
    });
    send(correlationId, {
      tag: LoreEventTag.METADATA,
      tagName: "metadata",
      data: {
        key: "branch",
        value: {
          tag: LoreMetadataType.CONTEXT,
          tagName: "context",
          data: probed.branchId,
        },
      },
    });
    sendComplete(correlationId);
    sendEnd(correlationId);
    return;
  }

  const currentBranch = Object.values(mockBranches).find(
    (branch) => branch.isCurrent
  );

  if (!Revision && currentBranch) {
    const revisionId =
      currentBranch.currentRevisionOverride || currentBranch.latest;

    send(correlationId, {
      tag: LoreEventTag.REVISION_INFO,
      tagName: "revisionInfo",
      data: {
        repository: "",
        revision: revisionId,
        revisionNumber: 0,
        parent: ["", ""],
      },
    });
  }

  sendComplete(correlationId);
  sendEnd(correlationId);
};
