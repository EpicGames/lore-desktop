// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { Tooltip, themeVars } from "@epicgames/eds-react";
import {
  useCallback,
  useState,
  type CSSProperties,
  type JSX,
  type ReactNode,
} from "react";

import {
  CONTEXT_MENU_BACKGROUND,
  CONTEXT_MENU_DISABLED_TEXT,
  CONTEXT_MENU_ICON_DEFAULT,
  CONTEXT_MENU_ITEM_HOVER_BG,
} from "../lib/menuTheme";

const baseStyle: CSSProperties = {
  appearance: "none",
  border: "none",
  margin: 0,
  padding: "0 0 0 8px",
  width: "100%",
  height: 22,
  display: "flex",
  alignItems: "center",
  gap: 8,
  font: "inherit",
  fontSize: "0.8125rem",
  lineHeight: 1.38,
  textAlign: "left",
  backgroundColor: CONTEXT_MENU_BACKGROUND,
  color: themeVars.color.foreground.primary,
  cursor: "pointer",
  outline: "none",
};

const wrapperStyle: CSSProperties = { width: "100%" };

export interface ContextMenuItemProps {
  readonly onClick: () => void;
  readonly children: ReactNode;
  readonly icon?: ReactNode;
  readonly disabled?: boolean;
  readonly tooltip?: string;
}

export function ContextMenuItem({
  onClick,
  children,
  icon,
  disabled = false,
  tooltip,
}: ContextMenuItemProps): JSX.Element {
  // The retired plugin expressed this as `:hover`/`:focus-visible`; the plugin
  // has no CSS-in-JS, so the same affordance is state-driven.
  const [highlighted, setHighlighted] = useState(false);
  const highlight = useCallback(() => setHighlighted(true), []);
  const unhighlight = useCallback(() => setHighlighted(false), []);

  const active = highlighted && !disabled;
  const style: CSSProperties = {
    ...baseStyle,
    backgroundColor: active
      ? CONTEXT_MENU_ITEM_HOVER_BG
      : CONTEXT_MENU_BACKGROUND,
    color: disabled
      ? CONTEXT_MENU_DISABLED_TEXT
      : themeVars.color.foreground.primary,
    cursor: disabled ? "default" : "pointer",
  };
  const iconColor = disabled
    ? CONTEXT_MENU_DISABLED_TEXT
    : active
      ? themeVars.color.foreground.primary
      : CONTEXT_MENU_ICON_DEFAULT;

  const button = (
    <button
      type="button"
      role="menuitem"
      style={style}
      aria-disabled={disabled || undefined}
      // Enabled-for-the-tooltip means still tabbable; -1 takes it out of the
      // tab order without costing the tooltip its hover events.
      tabIndex={disabled ? -1 : undefined}
      onClick={disabled ? undefined : onClick}
      onMouseEnter={highlight}
      onMouseLeave={unhighlight}
      onFocus={highlight}
      onBlur={unhighlight}
    >
      {icon ? (
        <span style={{ display: "flex", color: iconColor, flexShrink: 0 }}>
          {icon}
        </span>
      ) : null}
      <span>{children}</span>
    </button>
  );

  // Disabled buttons emit no hover events, so the tooltip anchors to a wrapper.
  return tooltip ? (
    <Tooltip label={tooltip} side="right">
      <div style={wrapperStyle}>{button}</div>
    </Tooltip>
  ) : (
    <div style={wrapperStyle}>{button}</div>
  );
}
