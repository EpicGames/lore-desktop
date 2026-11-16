// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag, LoreMetadataType } from "@lore-vcs/sdk/types/enums";

import { getActiveFixture } from "./fixtures/registry.js";
import { send, sendComplete, sendEnd } from "./mockBridge";

import type { ILoreRevisionHistoryCommandArgs } from "./mockBridge";
import type { IBranch } from "./mockData.js";

export const handleLoreRevisionHistory = (
  correlationId: string,
  args: string
) => {
  const { branches: mockBranches, revisions: mockRevisions } =
    getActiveFixture();
  const parsedArgs: ILoreRevisionHistoryCommandArgs = JSON.parse(
    args || "{}"
  ) as ILoreRevisionHistoryCommandArgs;
  const { Branch, Local, Remote, Revision } = parsedArgs;

  let branchId = "";
  let revisionId = Revision ?? "";
  const branchName = Branch || "main";
  let branchEntry: IBranch | undefined;

  if (!revisionId) {
    for (const b of Object.values(mockBranches)) {
      if (b.name === branchName || b.id === branchName) {
        branchEntry = b;
        branchId = b.id;
        if (Local) revisionId = b.latest;
        else if (Remote) revisionId = b.latestRemote;
        else revisionId = b.latestRemote || b.latest || "";
        break;
      }
    }
  }

  const isEmptyBranch =
    branchEntry !== undefined && branchEntry.latest === branchEntry.branchPoint;

  if (isEmptyBranch) {
    sendComplete(correlationId);
    sendEnd(correlationId);
    return;
  }

  send(correlationId, {
    tag: LoreEventTag.REVISION_HISTORY,
    tagName: "revisionHistory",
    data: {
      repository: "mock-repo",
      branch: branchId,
    },
  });

  let currentRev = revisionId;
  while (currentRev) {
    const rev = mockRevisions[currentRev];
    if (!rev) break;

    send(correlationId, {
      tag: LoreEventTag.REVISION_HISTORY_ENTRY,
      tagName: "revisionHistoryEntry",
      data: {
        revision: rev.id,
        revisionNumber: rev.number,
        parent: [rev.parentIdSelf, rev.parentIdMerge],
      },
    });

    send(correlationId, {
      tag: LoreEventTag.METADATA,
      tagName: "metadata",
      data: {
        key: "message",
        value: {
          tag: LoreMetadataType.STRING,
          tagName: "string",
          data: rev.message,
        },
      },
    });
    send(correlationId, {
      tag: LoreEventTag.METADATA,
      tagName: "metadata",
      data: {
        key: "timestamp",
        value: {
          tag: LoreMetadataType.NUMERIC,
          tagName: "numeric",
          data: rev.createdAt,
        },
      },
    });
    send(correlationId, {
      tag: LoreEventTag.METADATA,
      tagName: "metadata",
      data: {
        key: "created-by",
        value: {
          tag: LoreMetadataType.STRING,
          tagName: "string",
          data: rev.createdBy.id,
        },
      },
    });
    send(correlationId, {
      tag: LoreEventTag.METADATA,
      tagName: "metadata",
      data: {
        key: "committed-by",
        value: {
          tag: LoreMetadataType.STRING,
          tagName: "string",
          data: rev.createdBy.id,
        },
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
          data: rev.branchId,
        },
      },
    });

    currentRev = rev.parentIdSelf;
  }

  sendComplete(correlationId);
  sendEnd(correlationId);
};
