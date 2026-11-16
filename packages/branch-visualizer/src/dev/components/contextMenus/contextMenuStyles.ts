// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { themeVars } from "@epicgames/eds-react";

import { CONTEXT_MENU_BACKGROUND } from "./colors";
import { spacing } from "../../../theme/spacing";

import type { CSSObject } from "@emotion/react";

export const containerStyle: CSSObject = {
  display: "flex",
  flexDirection: "column",
  alignItems: "flex-start",
  padding: spacing(2),
  backgroundColor: CONTEXT_MENU_BACKGROUND,
  border: `1px solid ${themeVars.color.background.elevated.high}`,
  borderRadius: spacing(1),
  boxShadow: "0 2px 8px rgba(0, 0, 0, 0.5)",
  boxSizing: "border-box",
};

export const sectionStyle: CSSObject = {
  display: "flex",
  flexDirection: "column",
  width: "100%",
  gap: spacing(0.5),
  boxSizing: "border-box",
};
