// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { assignThemeVars } from "@epicgames/eds-react";

import {
  TOOLTIP_BACKGROUND,
  TOOLTIP_BORDER,
  TOOLTIP_TEXT,
} from "./contextMenus/colors";
import { spacing } from "../../theme/spacing";

import type { CSSObject } from "@emotion/react";

const PADDING = spacing(2.5);

const tooltipThemeVars = assignThemeVars((vars) => ({
  [vars.feedback.tooltip.radius]: "0",
  [vars.feedback.tooltip.padding.topBottom]: PADDING,
  [vars.feedback.tooltip.padding.startEnd]: PADDING,
  [vars.feedback.pointer.width]: "0",
  [vars.feedback.pointer.height]: "0",
}));

const CONTENT_SELECTOR = [
  '[data-radix-popper-content-wrapper] > [data-state="delayed-open"]',
  '[data-radix-popper-content-wrapper] > [data-state="instant-open"]',
].join(", ");

export const tooltipStyles: CSSObject = {
  [CONTENT_SELECTOR]: {
    ...tooltipThemeVars,
    background: TOOLTIP_BACKGROUND,
    border: `1px solid ${TOOLTIP_BORDER}`,
    color: TOOLTIP_TEXT,
    boxShadow: "none",
    fontSize: "0.75rem",
    lineHeight: 1.5,
    letterSpacing: "0",
    fontWeight: 400,
  },
};
