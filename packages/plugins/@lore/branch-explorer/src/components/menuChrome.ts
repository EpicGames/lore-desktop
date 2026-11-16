// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Shared chrome for the graph menus, which are a matched set differing only in
// width. Not in lib/menuTheme.ts with the colour literals: this needs themeVars,
// and lib/ is compiled by the plugin's CJS tsconfig, which cannot resolve EDS
// subpaths.

import { themeVars } from "@epicgames/eds-react";

import { CONTEXT_MENU_BACKGROUND } from "../lib/menuTheme";

import type { CSSProperties } from "react";

export function menuContainerStyle(width: number): CSSProperties {
  return {
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-start",
    padding: 8,
    width,
    backgroundColor: CONTEXT_MENU_BACKGROUND,
    border: `1px solid ${themeVars.color.background.elevated.high}`,
    borderRadius: 4,
    boxShadow: "0 2px 8px rgba(0, 0, 0, 0.5)",
    boxSizing: "border-box",
  };
}
