// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { ConsoleContent } from "@renderer/components/ConsoleContent";
import { useEffect } from "react";

import type { CssProps } from "@renderer/theme/styles";

const consoleWrapperStyle: CssProps = {
  width: "100%",
  height: "100%",
};

export const ConsolePage = () => {
  useEffect(() => {
    window.api.notifyConsoleReady();
  }, []);

  return (
    <div css={consoleWrapperStyle}>
      <ConsoleContent />
    </div>
  );
};
