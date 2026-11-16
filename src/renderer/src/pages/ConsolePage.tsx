// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { ConsoleContent } from "@renderer/components/ConsoleContent";
import { ConsoleHeader } from "@renderer/components/ConsoleHeader";

import type { CssProps } from "@renderer/theme/styles";

const consoleWrapperStyle: CssProps = {
  width: "100%",
  height: "100%",
};

export const ConsolePage = () => {
  return (
    <div css={consoleWrapperStyle}>
      <ConsoleHeader />
      <ConsoleContent />
    </div>
  );
};
