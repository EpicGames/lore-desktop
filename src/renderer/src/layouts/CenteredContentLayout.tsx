// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { spacing } from "@renderer/theme/spacing";

import type { CssProps } from "@renderer/theme/styles";
import type { PropsWithChildren } from "react";

export interface ICenteredContentLayoutProps extends PropsWithChildren {
  rootCss?: CssProps;
}

const centeredContentLayoutStyle: CssProps = {
  padding: spacing(2),
  display: "flex",
  flexDirection: "column",
  minHeight: "100%",
  minWidth: "100%",
};

export const CenteredContentLayout = ({
  children,
  rootCss = {},
}: ICenteredContentLayoutProps) => {
  return <div css={[centeredContentLayoutStyle, rootCss]}>{children}</div>;
};
