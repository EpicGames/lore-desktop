// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { Button, Tooltip, themeVars } from "@epicgames/eds-react";
import MergeIcon from "@epicgames/eds-react/icons/MergeIcon";
import SlidersHorizontalIcon from "@epicgames/eds-react/icons/SlidersHorizontalIcon";
import TrashIcon from "@epicgames/eds-react/icons/TrashIcon";
import {
  useEffect,
  useMemo,
  useRef,
  type CSSProperties,
  type JSX,
} from "react";

import { useBranchExplorerTranslation } from "../i18n";
import { isPersonalBranch, type BranchInfo } from "./buildBranchTree";
import { clampMenuPosition, type Point } from "../lib/clampMenuPosition";
import { useFocusTrap } from "../lib/useFocusTrap";

const MENU_WIDTH = 200;
// Default EDS ghost Button (size "md") renders ~40px tall; used only to
// estimate the menu height for off-screen clamping.
const MENU_ITEM_HEIGHT = 40;
const MENU_ITEM_GAP = 4;
const MENU_VERTICAL_PADDING = 8;

// Mirrors the host's right-click menus: a neutral surface with a subdued
// border and ghost-button rows rather than a bespoke elevated panel.
const menuStyle: CSSProperties = {
  position: "fixed",
  display: "flex",
  flexDirection: "column",
  alignItems: "flex-start",
  gap: MENU_ITEM_GAP,
  minWidth: MENU_WIDTH,
  padding: 4,
  background: themeVars.color.neutral[200],
  border: `1px solid ${themeVars.color.border.subdued}`,
  borderRadius: themeVars.size.borderRadius[4],
  zIndex: 99,
};

const itemStyle: CSSProperties = {
  width: "100%",
  justifyContent: "flex-start",
};

const itemWrapperStyle: CSSProperties = { width: "100%" };

function isDefaultBranch(name: string): boolean {
  return name === "main" || name === "master";
}

interface MenuAction {
  readonly key: string;
  readonly label: string;
  readonly icon: JSX.Element;
  readonly disabled: boolean;
  readonly disabledReason?: string;
  readonly onActivate: () => void;
}

export interface BranchContextMenuProps {
  readonly branch: BranchInfo;
  readonly position: Point;
  readonly onClose: () => void;
  readonly onRequestSwitch?: (branch: BranchInfo) => void;
  // Lore merges into the synced branch; the label is generic to keep the menu
  // width bounded. currentBranchName only gates that a branch is synced.
  readonly onRequestMerge?: (branch: BranchInfo) => void;
  readonly currentBranchName?: string;
  readonly onRequestDelete?: (branch: BranchInfo) => void;
}

export function BranchContextMenu({
  branch,
  position,
  onClose,
  onRequestSwitch,
  onRequestMerge,
  currentBranchName,
  onRequestDelete,
}: BranchContextMenuProps): JSX.Element {
  const { t } = useBranchExplorerTranslation();
  const ref = useRef<HTMLDivElement>(null);
  useFocusTrap(ref);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === "Escape") onClose();
    };
    const onPointerDown = (e: MouseEvent): void => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onPointerDown);
    // Fixed-positioned: close on scroll/focus-loss; capture catches nested scrollers.
    document.addEventListener("scroll", onClose, true);
    window.addEventListener("blur", onClose);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("scroll", onClose, true);
      window.removeEventListener("blur", onClose);
    };
  }, [onClose]);

  const actions = useMemo<MenuAction[]>(() => {
    const list: MenuAction[] = [];
    if (onRequestSwitch) {
      // Mirrors the row's double-click behaviour: switching to the current
      // branch is a no-op, so surface it disabled rather than offering it.
      list.push({
        key: "switch",
        label: t("branchMenu.switch"),
        icon: <SlidersHorizontalIcon size={12} />,
        disabled: branch.isCurrent,
        disabledReason: t("branchMenu.alreadyOnBranch"),
        onActivate: () => onRequestSwitch(branch),
      });
    }
    if (onRequestMerge && currentBranchName) {
      // Only gate the certain case (a branch can't merge into itself). Whether
      // there's anything to merge is an ancestry question lore answers at click time.
      list.push({
        key: "merge",
        label: t("branchMenu.merge"),
        icon: <MergeIcon size={12} />,
        disabled: branch.isCurrent,
        disabledReason: t("branchMenu.cannotMergeIntoItself"),
        onActivate: () => onRequestMerge(branch),
      });
    }
    if (onRequestDelete) {
      // Archive is disabled for every personal branch, the user's own included,
      // matching GraphBranchContextMenu's isPersonalBranch gate.
      const isPersonal = isPersonalBranch(branch);
      list.push({
        key: "archive",
        label: t("branchMenu.archive"),
        icon: <TrashIcon size={12} />,
        disabled:
          isPersonal || branch.isCurrent || isDefaultBranch(branch.name),
        disabledReason: isPersonal
          ? t("branchMenu.cannotArchivePersonal")
          : branch.isCurrent
            ? t("branchMenu.cannotArchiveCurrent")
            : t("branchMenu.cannotArchiveDefault"),
        onActivate: () => onRequestDelete(branch),
      });
    }
    return list;
  }, [
    branch,
    onRequestSwitch,
    onRequestMerge,
    currentBranchName,
    onRequestDelete,
    t,
  ]);

  const menuPositionStyle = useMemo<CSSProperties>(() => {
    const menuHeight =
      actions.length * MENU_ITEM_HEIGHT +
      Math.max(0, actions.length - 1) * MENU_ITEM_GAP +
      MENU_VERTICAL_PADDING;
    const { x, y } = clampMenuPosition(
      position,
      { width: MENU_WIDTH, height: menuHeight },
      {
        left: 0,
        top: 0,
        width: window.innerWidth,
        height: window.innerHeight,
      }
    );
    return { ...menuStyle, left: x, top: y };
  }, [position, actions.length]);

  return (
    <div
      ref={ref}
      role="menu"
      aria-label={t("branchMenu.ariaLabel", { name: branch.name })}
      style={menuPositionStyle}
    >
      {actions.map((action) => {
        const button = (
          <Button
            variant="ghost"
            role="menuitem"
            icon={action.icon}
            aria-disabled={action.disabled || undefined}
            disabled={action.disabled}
            onClick={() => {
              action.onActivate();
              onClose();
            }}
            style={itemStyle}
          >
            {action.label}
          </Button>
        );

        // Disabled buttons don't emit hover events, so wrap in a div the
        // Tooltip can anchor to for the "why it's disabled" hint.
        return action.disabled && action.disabledReason ? (
          <Tooltip key={action.key} label={action.disabledReason}>
            <div style={itemWrapperStyle}>{button}</div>
          </Tooltip>
        ) : (
          <div key={action.key} style={itemWrapperStyle}>
            {button}
          </div>
        );
      })}
    </div>
  );
}
