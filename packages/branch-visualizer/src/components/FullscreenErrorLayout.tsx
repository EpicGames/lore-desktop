// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { themeVars } from "@epicgames/eds-react";

import type { ReactNode } from "react";

interface IFullscreenErrorLayoutProps {
  children: ReactNode;
}

export const FullscreenErrorLayout = ({
  children,
}: IFullscreenErrorLayoutProps) => (
  <div
    css={{
      width: "100%",
      height: "100%",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: themeVars.color.neutral["150"],
    }}
  >
    <div>{children}</div>
  </div>
);
