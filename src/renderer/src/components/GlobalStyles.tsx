// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { css, Global } from "@emotion/react";
import { themeVars } from "@epicgames/eds-react";
import config from "@shared/config";
import githubDark from "highlight.js/styles/github-dark.css?inline";

import type { CssProps } from "@renderer/theme/styles";

export const GlobalStyles = (overrides: CssProps = {}) => {
  return (
    <Global
      styles={[
        {
          "html, body": {
            fontFamily: ["Inter", "sans-serif"].join(","),
          },
          html: {
            height: "100%",
            width: "100%",
            fontSize: "16px",
          },
          body: {
            maxHeight: "100%",
            fontSize: "0.875rem",
            fontWeight: 400,
            letterSpacing: "0.02em",
            lineHeight: 1,
            color: themeVars.color.foreground.secondary,
            fontFamily: themeVars.font.family.base,
            backgroundColor: `${themeVars.color.neutral[100]} !important`,
            margin: 0,
            overflow: "hidden",
          },
          "#root": {
            display: "flex",
            overflow: "hidden",
            position: "absolute",
            top: "0",
            left: "0",
            right: "0",
            bottom: `${config.consoleHeightMinimized}px`,
          },
          "#console-root": {
            display: "flex",
            height: "100%",
          },
          "*": {
            boxSizing: "border-box",
          },
          "*::-webkit-scrollbar": {
            width: "8px",
            height: "8px",
          },
          "*::-webkit-scrollbar-track": {
            background: "rgba(0, 0, 0, 0)",
          },
          "*::-webkit-scrollbar-thumb": {
            backgroundColor: themeVars.color.border.subtle,
            borderRadius: "6px",
            border: "5px solid rgba(0, 0, 0, 0)",
            "&:active, &:hover": {
              backgroundColor: themeVars.color.border.subtle,
            },
          },
          "*::-webkit-scrollbar-corner": {
            backgroundColor: "transparent",
          },
          "*::-webkit-scrollbar-button": {
            display: "none !important" as "none",
            width: "0 !important",
            height: "0 !important",
          },
          "h5, h6": {
            fontFamily: themeVars.font.family.base,
            lineHeight: 1.25,
            letterSpacing: 0,
            fontSize: "1.125rem",
            fontWeight: 700,
          },
          "button, input, textarea": {
            letterSpacing: "0.02em",
          },
          // Overrides EDS's `.menu:empty { display: none }`, whose none -> block flip on
          // first open can leave the popover invisible. [data-rac] spares ComboBox.
          '[data-rac][role="menu"]:empty': {
            display: "block",
          },
        },
        css(githubDark),
        overrides,
      ]}
    />
  );
};
