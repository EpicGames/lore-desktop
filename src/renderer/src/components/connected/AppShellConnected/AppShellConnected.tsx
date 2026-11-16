// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { useAppSelector } from "@renderer/state/hooks";
import { selectPluginsScreenOpen } from "@renderer/state/selectors/pluginsScreenSelector";

import type { CssProps } from "@renderer/theme/styles";
import type { ReactNode } from "react";

const appShellStyle: CssProps = {
  flex: "1 1 auto",
  minHeight: 0,
  display: "flex",
  flexDirection: "column",
};

// The Plugins screen is a fixed overlay rather than an EDS Modal: it wraps Tab
// at its own edges, and `inert` keeps the app shell out of the tab order and
// away from pointer and assistive tech. EDS portals (install modal,
// confirmation dialog) mount on body, outside this element, and stay
// interactive.
export const AppShellConnected = ({ children }: { children: ReactNode }) => {
  const pluginsScreenOpen = useAppSelector(selectPluginsScreenOpen);

  return (
    <div css={appShellStyle} inert={pluginsScreenOpen} data-testid="app-shell">
      {children}
    </div>
  );
};
