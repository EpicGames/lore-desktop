// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { Divider, themeVars } from "@epicgames/eds-react";

import { CONTEXT_MENU_BACKGROUND } from "./colors";
import { spacing } from "../../../theme/spacing";

import type { CSSObject } from "@emotion/react";

const headerStyle: CSSObject = {
  display: "flex",
  alignItems: "center",
  padding: spacing(0, 0, 0, 2),
  gap: spacing(2),
  height: spacing(5),
  backgroundColor: CONTEXT_MENU_BACKGROUND,
  marginBottom: spacing(0.5),
};

const titleStyle: CSSObject = {
  fontSize: "0.5625rem",
  fontWeight: 700,
  lineHeight: 1,
  letterSpacing: "1.2px",
  textTransform: "uppercase",
  color: themeVars.color.foreground.secondary,
};

const dividerStyle: CSSObject = {
  flex: 1,
  alignSelf: "center",
  backgroundColor: themeVars.color.border.subtle,
  height: 0,
};

export interface IContextMenuSectionHeaderProps {
  title: string;
}

export const ContextMenuSectionHeader = ({
  title,
}: IContextMenuSectionHeaderProps) => (
  <div css={headerStyle}>
    <div css={titleStyle}>{title}</div>
    <Divider css={dividerStyle} />
  </div>
);
