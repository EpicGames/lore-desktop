// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { themeVars } from "@epicgames/eds-react";
import { spacing } from "@renderer/theme/spacing";

import type { CssProps } from "@renderer/theme/styles";

export const containerStyle: CssProps = {
  flex: 1,
  minHeight: 0,
  overflow: "hidden",
  // Round Monaco's scrollbar sliders to match native 6px border-radius
  ".monaco-scrollable-element .slider": {
    borderRadius: spacing(1.5),
  },
  // 4px left/right padding on line numbers + 1px right border on the gutter
  ".monaco-editor .margin": {
    boxShadow: `inset -1px 0 0 ${themeVars.color.neutral[200]}`,
  },
  ".monaco-editor .line-numbers": {
    left: `${spacing()} !important`,
  },
  // 12px left padding on the result pane's text lines, matching other panes.
  ".monaco-editor .view-line": {
    paddingLeft: spacing(3),
  },
  ".conflict-block-unresolved": {
    border: `2px solid ${themeVars.color.border.critical.default}`,
    borderRadius: spacing(),
  },
  // Diff background tints are custom-blended to sit subtly on the dark editor
  // background. EDS tokens are too saturated/opaque for this purpose.
  ".conflict-block-unresolved-line": {
    background: "#25171C !important",
  },
  ".conflict-block-resolved-line": {
    background: "#12261E !important",
  },
  // Semi-transparent so the selection highlight (rendered behind) is visible.
  ".conflict-insert-line-bg": {
    background: "rgba(18, 38, 30, 0.65) !important",
  },
  ".conflict-insert-line-gutter": {
    background: "#1C4428 !important",
  },
  ".conflict-deleted-line-bg": {
    background: "rgba(37, 23, 28, 0.65) !important",
  },
  ".conflict-deleted-line-gutter": {
    background: "#542426 !important",
  },
  // Hide line numbers for non-conflict deleted lines
  // (.cmdr margin decoration and .line-numbers are siblings in the same row).
  ".conflict-deleted-line-gutter ~ .line-numbers": {
    color: "transparent !important",
  },
  ".conflict-viewzone-header": {
    display: "flex",
    gap: spacing(),
    padding: spacing(0.5, 2),
    background: themeVars.color.background.elevated.low,
    fontSize: themeVars.size.font[11],
    alignItems: "center",
    lineHeight: themeVars.size.lineHeight[165],
    fontFamily: "inherit",
    // Let clicks pass through to the editor for text selection;
    // only interactive children (buttons) re-enable pointer events.
    pointerEvents: "none",
    position: "relative",
    zIndex: 1,
  },
  // Match EDS ghost sm button style used in the side-panel block action headers
  ".conflict-viewzone-reset-btn": {
    marginLeft: "auto",
    padding: spacing(0, 1),
    fontSize: themeVars.size.font[11],
    lineHeight: themeVars.size.lineHeight[130],
    height: "16px",
    background: "transparent",
    border: "none",
    outline: "none",
    color: themeVars.color.foreground.primary,
    borderRadius: spacing(0.5),
    cursor: "pointer",
    fontFamily: "inherit",
    pointerEvents: "auto",
    "&:hover": { textDecoration: "underline" },
    "&:focus, &:focus-visible": { outline: "none" },
  },
};
