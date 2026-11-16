// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// eslint-disable-next-line import/order
import "./utils/i18n";

import { Global } from "@emotion/react";
import { highDensityThemeClass } from "@epicgames/eds-react";
import { createRoot } from "react-dom/client";

import { GlobalStyles } from "./components/GlobalStyles";
import { ConsolePage } from "./pages/ConsolePage";

import type { CssProps } from "./theme/styles";

const globalConsoleStyle: CssProps = {
  body: {
    height: "100%",
  },
};

document.getElementsByTagName("html")[0].className = highDensityThemeClass;

createRoot(document.getElementById("console-root")!).render(
  <>
    <GlobalStyles />
    <Global styles={globalConsoleStyle} />
    <ConsolePage />
  </>
);
