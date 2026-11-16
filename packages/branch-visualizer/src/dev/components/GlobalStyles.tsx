// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { Global, css } from "@emotion/react";
import { themeVars } from "@epicgames/eds-react";

import { tooltipStyles } from "./tooltipOverrides";

export const GlobalStyles = () => {
  return (
    <Global
      styles={css({
        "*": { boxSizing: "border-box" },
        html: {
          margin: 0,
          padding: 0,
          height: "100%",
          width: "100%",
        },
        body: {
          margin: 0,
          padding: 0,
          height: "100%",
          backgroundColor: themeVars.color.neutral["100"],
          color: themeVars.color.foreground.primary,
          fontFamily: "Roboto, sans-serif",
        },
        "#root": {
          height: "100%",
        },
        // Override EDS components font to use Roboto instead of Inter
        '[class^="eds_"], [class*=" eds_"]': {
          fontFamily: "Roboto, sans-serif",
        },
        ...tooltipStyles,
      })}
    />
  );
};
