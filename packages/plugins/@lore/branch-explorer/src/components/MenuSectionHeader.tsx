// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { themeVars } from "@epicgames/eds-react";

import { CONTEXT_MENU_BACKGROUND } from "../lib/menuTheme";

import type { CSSProperties, JSX } from "react";

const headerStyle: CSSProperties = {
  display: "flex",
  alignItems: "center",
  padding: "0 0 0 8px",
  gap: 8,
  height: 20,
  backgroundColor: CONTEXT_MENU_BACKGROUND,
  marginBottom: 2,
};

const titleStyle: CSSProperties = {
  fontSize: "0.5625rem",
  fontWeight: 700,
  lineHeight: 1,
  letterSpacing: "1.2px",
  textTransform: "uppercase",
  color: themeVars.color.foreground.secondary,
  whiteSpace: "nowrap",
};

const dividerStyle: CSSProperties = {
  flex: 1,
  height: 1,
  backgroundColor: themeVars.color.border.subtle,
};

export interface MenuSectionHeaderProps {
  readonly title: string;
}

export function MenuSectionHeader({
  title,
}: MenuSectionHeaderProps): JSX.Element {
  return (
    <div style={headerStyle}>
      <div style={titleStyle}>{title}</div>
      <div style={dividerStyle} />
    </div>
  );
}
