// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { Text } from "@epicgames/eds-react";
import { spacing } from "@renderer/theme/spacing";
import { centeredBoxStyle } from "@renderer/theme/styles";

import type { CssProps } from "@renderer/theme/styles";

const wrapperStyle: CssProps = {
  height: "100%",
  padding: spacing(2),
  gap: spacing(2),
};
const labelStyle: CssProps = {
  lineHeight: 1,
};

export interface IErrorWithLabelProps {
  rootCss?: CssProps;
  icon?: React.ReactNode;
  label: string;
}

export const ErrorWithLabel = ({
  rootCss = {},
  icon = null,
  label,
}: IErrorWithLabelProps) => {
  return (
    <div css={[centeredBoxStyle, wrapperStyle, rootCss]}>
      {icon}
      <Text css={labelStyle} variant="headingSM">
        {label}
      </Text>
    </div>
  );
};
