// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Branch-lane context menu for the graph viewport. Distinct from the
// sidebar's BranchContextMenu, which is EDS-styled and offers
// switch/merge/archive; this one matches the graph popover's chrome and
// offers archive, or restore on a revealed archived lane.

import { useCallback, useRef, type CSSProperties, type JSX } from "react";

import { ContextMenuItem } from "./ContextMenuItem";
import { menuContainerStyle } from "./menuChrome";
import { MenuSectionHeader } from "./MenuSectionHeader";
import { useBranchExplorerTranslation } from "../i18n";
import { useEscapeToClose } from "../lib/useEscapeToClose";
import { useFocusTrap } from "../lib/useFocusTrap";

const containerStyle = menuContainerStyle(240);

const sectionStyle: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  width: "100%",
  gap: 2,
  boxSizing: "border-box",
};

export interface GraphBranchContextMenuProps {
  readonly branchId: string;
  readonly isPersonalBranch: boolean;
  readonly isCurrentBranch: boolean;
  readonly isTrackedBranch: boolean;
  readonly isRevealedArchived: boolean;
  readonly onArchive: (branchId: string) => void;
  readonly onRestore: (branchId: string) => void;
  readonly onClose: () => void;
}

export function GraphBranchContextMenu({
  branchId,
  isPersonalBranch,
  isCurrentBranch,
  isTrackedBranch,
  isRevealedArchived,
  onArchive,
  onRestore,
  onClose,
}: GraphBranchContextMenuProps): JSX.Element {
  const { t } = useBranchExplorerTranslation();
  const ref = useRef<HTMLDivElement>(null);
  useEscapeToClose(onClose);
  useFocusTrap(ref);

  const disabled = isPersonalBranch || isCurrentBranch || isTrackedBranch;
  const tooltip = isPersonalBranch
    ? t("graphBranchMenu.cannotArchivePersonal")
    : isCurrentBranch || isTrackedBranch
      ? t("graphBranchMenu.cannotArchiveSynced")
      : undefined;

  const handleArchive = useCallback(() => {
    onArchive(branchId);
    onClose();
  }, [onArchive, branchId, onClose]);

  const handleRestore = useCallback(() => {
    onRestore(branchId);
    onClose();
  }, [onRestore, branchId, onClose]);

  return (
    <div
      ref={ref}
      role="menu"
      aria-label={t("graphBranchMenu.header")}
      style={containerStyle}
    >
      <div style={sectionStyle}>
        <MenuSectionHeader title={t("graphBranchMenu.header")} />
        {isRevealedArchived ? (
          <ContextMenuItem onClick={handleRestore}>
            {t("graphBranchMenu.restore")}
          </ContextMenuItem>
        ) : (
          <ContextMenuItem
            onClick={handleArchive}
            disabled={disabled}
            tooltip={tooltip}
          >
            {t("graphBranchMenu.archive")}
          </ContextMenuItem>
        )}
      </div>
    </div>
  );
}
