// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { Tooltip, themeVars } from "@epicgames/eds-react";

import {
  CONTEXT_MENU_BACKGROUND,
  CONTEXT_MENU_DISABLED_TEXT,
  CONTEXT_MENU_ICON_DEFAULT,
  CONTEXT_MENU_ITEM_HOVER_BG,
} from "./colors";
import { spacing } from "../../../theme/spacing";

import type { CSSObject } from "@emotion/react";
import type { ReactElement, ReactNode } from "react";

const buttonStyle: CSSObject = {
  appearance: "none",
  border: "none",
  margin: 0,
  padding: spacing(0, 0, 0, 2),
  width: "100%",
  height: "22px",
  display: "flex",
  alignItems: "center",
  gap: spacing(2),
  backgroundColor: CONTEXT_MENU_BACKGROUND,
  color: themeVars.color.foreground.primary,
  font: "inherit",
  fontSize: "0.8125rem",
  lineHeight: 1.38,
  textAlign: "left",
  cursor: "pointer",
  "& svg": { color: CONTEXT_MENU_ICON_DEFAULT },
  "&:hover, &:focus-visible": {
    backgroundColor: CONTEXT_MENU_ITEM_HOVER_BG,
  },
  "&:hover svg, &:focus-visible svg": {
    color: themeVars.color.foreground.primary,
  },
  "&:focus-visible": {
    outline: "none",
  },
};

const disabledStyle: CSSObject = {
  color: CONTEXT_MENU_DISABLED_TEXT,
  cursor: "default",
  "& svg": { color: CONTEXT_MENU_DISABLED_TEXT },
  "&:hover, &:focus-visible": {
    backgroundColor: CONTEXT_MENU_BACKGROUND,
  },
  "&:hover svg, &:focus-visible svg": {
    color: CONTEXT_MENU_DISABLED_TEXT,
  },
};

export interface IContextMenuItemProps {
  onClick: () => void;
  children: ReactNode;
  icon?: ReactElement;
  disabled?: boolean;
  tooltip?: string | null;
}

export const ContextMenuItem = ({
  onClick,
  children,
  icon,
  disabled = false,
  tooltip,
}: IContextMenuItemProps) => {
  const button = (
    <button
      role="menuitem"
      css={disabled ? { ...buttonStyle, ...disabledStyle } : buttonStyle}
      onClick={onClick}
      disabled={disabled}
    >
      {icon}
      <span>{children}</span>
    </button>
  );

  if (!tooltip) return button;

  return (
    <Tooltip label={tooltip} side="right">
      <div>{button}</div>
    </Tooltip>
  );
};
