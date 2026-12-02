// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { useRef } from "react";

import { ContextMenuItem } from "./ContextMenuItem";
import { ContextMenuSectionHeader } from "./ContextMenuSectionHeader";
import { containerStyle, sectionStyle } from "./contextMenuStyles";
import { unarchiveBranch } from "./editorCommands";
import { useEscapeToClose } from "./useEscapeToClose";
import { useFocusTrap } from "./useFocusTrap";

const menuStyle = { ...containerStyle, width: "240px" };

export interface IArchivedBranchContextMenuProps {
  branchId: string;
  isViewedBranch: boolean;
  onViewBranch: () => void;
  onClose: () => void;
}

export const ArchivedBranchContextMenu = ({
  branchId,
  isViewedBranch,
  onViewBranch,
  onClose,
}: IArchivedBranchContextMenuProps) => {
  const containerRef = useRef<HTMLDivElement>(null);

  useEscapeToClose(onClose);
  useFocusTrap(containerRef);

  const onRestoreClick = () => {
    unarchiveBranch(branchId);
    onClose();
  };

  const onPreviewClick = () => {
    onViewBranch();
    onClose();
  };

  return (
    <div
      ref={containerRef}
      role="menu"
      aria-label="Archived branch actions"
      css={menuStyle}
    >
      <div css={sectionStyle}>
        <ContextMenuSectionHeader title="Archived branch actions" />
        <ContextMenuItem onClick={onRestoreClick}>
          Restore Branch
        </ContextMenuItem>
        <ContextMenuItem onClick={onPreviewClick} disabled={isViewedBranch}>
          Preview Branch
        </ContextMenuItem>
      </div>
    </div>
  );
};
