// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { ProgressIndicator } from "@epicgames/eds-react";

import type { CssProps } from "@renderer/theme/styles";

interface Props {
  ariaLabel: string;
  wrapperCss?: CssProps;
}

const baseStyle: CssProps = { display: "block" };

export const LoadingProgressBar = ({ ariaLabel, wrapperCss }: Props) => (
  <div css={[baseStyle, wrapperCss]}>
    <ProgressIndicator variant="linear" aria-label={ariaLabel} />
  </div>
);
