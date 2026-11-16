// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Maps a visualizer ClickContext to the menu it should open. Extracted from the
// page so the mapping is testable on its own: driving it through the page means
// building graph fixtures, which is worth doing once (for the real dismissal
// path) but not for every permutation.

import { ClickContextType } from "@lore-vcs/branch-visualizer";

import { GraphBranchContextMenu } from "./GraphBranchContextMenu";
import { GraphMenuFrame } from "./GraphMenuFrame";
import { RevisionContextMenu } from "./RevisionContextMenu";

import type { SyncToRevisionRequest } from "./RevisionContextMenu";
import type { GraphMenuAnchor } from "../lib/useGraphMenuAnchor";
import type { ClickContext } from "@lore-vcs/branch-visualizer";
import type { ReactElement } from "react";

export interface GraphMenuDeps {
  readonly readAnchor: () => GraphMenuAnchor;
  readonly onClose: () => void;
  readonly canSyncBranch: (branchId: string) => boolean;
  readonly onSyncToRevision: (request: SyncToRevisionRequest) => void;
  readonly onArchiveBranch: (branchId: string) => void;
  readonly onRestoreBranch: (branchId: string) => void;
}

export function renderGraphMenu(
  context: ClickContext,
  deps: GraphMenuDeps
): ReactElement | null {
  const {
    readAnchor,
    onClose,
    canSyncBranch,
    onSyncToRevision,
    onArchiveBranch,
    onRestoreBranch,
  } = deps;

  if (context.type === ClickContextType.NODE) {
    // Deliberately not gated on isRevealedArchived: the retired plugin showed
    // the popover on archived lanes too, and it suppresses its own sync action
    // in that state.
    return (
      <GraphMenuFrame readAnchor={readAnchor}>
        <RevisionContextMenu
          context={context}
          onClose={onClose}
          canSyncBranch={canSyncBranch(context.displayInfo.branch.id)}
          onSyncToRevision={onSyncToRevision}
        />
      </GraphMenuFrame>
    );
  }

  if (
    context.type === ClickContextType.BRANCH_LABEL ||
    context.type === ClickContextType.EDGE
  ) {
    // Both triggers stay live on a revealed archived lane (the edge's
    // !isArchivedLineage gate is about synthesized lineage edges, not reveals),
    // so the menu must swap Archive for Restore there: archiving an
    // already-deleted branch would silently no-op.
    return (
      <GraphMenuFrame readAnchor={readAnchor}>
        <GraphBranchContextMenu
          branchId={context.branchId}
          isPersonalBranch={context.isPersonalBranch}
          isCurrentBranch={context.isCurrentBranch}
          isTrackedBranch={context.isTrackedBranch}
          isRevealedArchived={context.isRevealedArchived}
          onArchive={onArchiveBranch}
          onRestore={onRestoreBranch}
          onClose={onClose}
        />
      </GraphMenuFrame>
    );
  }

  return null;
}
