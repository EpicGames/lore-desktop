// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { useRef } from "react";

import { ContextMenuItem } from "./ContextMenuItem";
import { ContextMenuSectionHeader } from "./ContextMenuSectionHeader";
import { containerStyle, sectionStyle } from "./contextMenuStyles";
import {
  archiveBranch,
  mergeFromBranch,
  switchToBranch,
} from "./editorCommands";
import { useEscapeToClose } from "./useEscapeToClose";
import { useFocusTrap } from "./useFocusTrap";

const menuStyle = { ...containerStyle, width: "240px" };

export enum ArchiveDisabledReason {
  PERSONAL = "personal",
  SYNCED = "synced",
  DEFAULT = "default",
  PENDING_CHANGES = "pending-changes",
}

export enum SwitchDisabledReason {
  SAME_BRANCH = "same-branch",
}

export enum MergeDisabledReason {
  SAME_BRANCH = "same-branch",
  PERSONAL_BACKUP = "personal-backup",
}

const ARCHIVE_DISABLED_TOOLTIP: Record<
  ArchiveDisabledReason,
  (branchName: string) => string
> = {
  [ArchiveDisabledReason.PERSONAL]: () => "Can't archive a personal branch.",
  [ArchiveDisabledReason.SYNCED]: () =>
    "Can't archive the currently synced branch.",
  [ArchiveDisabledReason.DEFAULT]: (branchName) =>
    `Branch '${branchName}' cannot be archived.`,
  [ArchiveDisabledReason.PENDING_CHANGES]: () =>
    "Can't archive a branch if there are pending changes.",
};

const SWITCH_DISABLED_TOOLTIP: Record<SwitchDisabledReason, string> = {
  [SwitchDisabledReason.SAME_BRANCH]: "Can't switch to same branch.",
};

const MERGE_DISABLED_TOOLTIP: Record<MergeDisabledReason, string> = {
  [MergeDisabledReason.SAME_BRANCH]: "Can't merge to same branch.",
  [MergeDisabledReason.PERSONAL_BACKUP]:
    "Can't merge from this branch because it's a personal backup branch.",
};

export interface IBranchContextMenuProps {
  branchId: string;
  branchName: string;
  archiveDisabledReason: ArchiveDisabledReason | null;
  switchDisabledReason: SwitchDisabledReason | null;
  mergeDisabledReason: MergeDisabledReason | null;
  isViewedBranch: boolean;
  onViewBranch: () => void;
  onClose: () => void;
}

export const BranchContextMenu = ({
  branchId,
  branchName,
  archiveDisabledReason,
  switchDisabledReason,
  mergeDisabledReason,
  isViewedBranch,
  onViewBranch,
  onClose,
}: IBranchContextMenuProps) => {
  const containerRef = useRef<HTMLDivElement>(null);

  useEscapeToClose(onClose);
  useFocusTrap(containerRef);

  const archiveTooltip = archiveDisabledReason
    ? ARCHIVE_DISABLED_TOOLTIP[archiveDisabledReason](branchName)
    : null;
  const switchTooltip = switchDisabledReason
    ? SWITCH_DISABLED_TOOLTIP[switchDisabledReason]
    : null;
  const mergeTooltip = mergeDisabledReason
    ? MERGE_DISABLED_TOOLTIP[mergeDisabledReason]
    : null;

  const onSwitchClick = () => {
    switchToBranch(branchId);
    onClose();
  };

  const onPreviewClick = () => {
    onViewBranch();
    onClose();
  };

  const onMergeClick = () => {
    mergeFromBranch(branchId);
    onClose();
  };

  const onArchiveClick = () => {
    archiveBranch(branchId);
    onClose();
  };

  return (
    <div
      ref={containerRef}
      role="menu"
      aria-label="Branch actions"
      css={menuStyle}
    >
      <div css={sectionStyle}>
        <ContextMenuSectionHeader title="Branch actions" />
        <ContextMenuItem
          onClick={onSwitchClick}
          disabled={switchDisabledReason !== null}
          tooltip={switchTooltip}
        >
          Switch to Branch
        </ContextMenuItem>
        <ContextMenuItem onClick={onPreviewClick} disabled={isViewedBranch}>
          Preview Branch
        </ContextMenuItem>
        <ContextMenuItem
          onClick={onMergeClick}
          disabled={mergeDisabledReason !== null}
          tooltip={mergeTooltip}
        >
          Merge from Branch
        </ContextMenuItem>
        <ContextMenuItem
          onClick={onArchiveClick}
          disabled={archiveDisabledReason !== null}
          tooltip={archiveTooltip}
        >
          Archive Branch
        </ContextMenuItem>
      </div>
    </div>
  );
};
