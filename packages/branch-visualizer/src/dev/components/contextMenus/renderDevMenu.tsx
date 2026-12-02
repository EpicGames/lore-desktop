// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { ArchivedBranchContextMenu } from "./ArchivedBranchContextMenu";
import {
  ArchiveDisabledReason,
  BranchContextMenu,
  MergeDisabledReason,
  SwitchDisabledReason,
} from "./BranchContextMenu";
import { RevisionContextMenu } from "./RevisionContextMenu";
import { ClickContextType } from "../../../types/contextMenu";

import type {
  BranchLabelClickContext,
  EdgeClickContext,
  MenuRenderFunction,
} from "../../../types/contextMenu";

type BranchContext = BranchLabelClickContext | EdgeClickContext;

const getArchiveDisabledReason = (
  ctx: BranchContext
): ArchiveDisabledReason | null => {
  if (ctx.isPersonalBranch) return ArchiveDisabledReason.PERSONAL;
  if (ctx.isDefaultBranch) return ArchiveDisabledReason.DEFAULT;
  if (ctx.hasCurrentUserPendingChanges)
    return ArchiveDisabledReason.PENDING_CHANGES;
  if (ctx.isCurrentBranch || ctx.isTrackedBranch)
    return ArchiveDisabledReason.SYNCED;
  return null;
};

const getSwitchDisabledReason = (
  ctx: BranchContext
): SwitchDisabledReason | null =>
  ctx.isSameEffectiveBranch ? SwitchDisabledReason.SAME_BRANCH : null;

const getMergeDisabledReason = (
  ctx: BranchContext
): MergeDisabledReason | null => {
  if (ctx.isPersonalBranch) return MergeDisabledReason.PERSONAL_BACKUP;
  if (ctx.isSameEffectiveBranch) return MergeDisabledReason.SAME_BRANCH;
  return null;
};

export const renderDevMenu: MenuRenderFunction = (context, onClose) => {
  if (context.type === ClickContextType.NODE) {
    return <RevisionContextMenu context={context} onClose={onClose} />;
  }
  if (context.isRevealedArchived) {
    return (
      <ArchivedBranchContextMenu
        branchId={context.branchId}
        isViewedBranch={context.isViewedBranch}
        onViewBranch={context.viewBranch}
        onClose={onClose}
      />
    );
  }
  return (
    <BranchContextMenu
      branchId={context.branchId}
      branchName={context.branchName}
      archiveDisabledReason={getArchiveDisabledReason(context)}
      switchDisabledReason={getSwitchDisabledReason(context)}
      mergeDisabledReason={getMergeDisabledReason(context)}
      isViewedBranch={context.isViewedBranch}
      onViewBranch={context.viewBranch}
      onClose={onClose}
    />
  );
};
