// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { Skeleton } from "@epicgames/eds-react";
import { spacing } from "@renderer/theme/spacing";
import { memo } from "react";

import type { CssProps } from "@renderer/theme/styles";

const containerStyle: CssProps = {
  display: "flex",
  flexDirection: "column",
  gap: spacing(0.5),
  paddingTop: spacing(2),
  width: "100%",
};

const skeletonRowStyle: CssProps = {
  display: "flex",
  alignItems: "center",
  gap: spacing(),
  padding: spacing(0.5, 1),
  width: "60%",
};

const indentStyles: Record<number, CssProps> = {
  0: {},
  1: { marginLeft: spacing(6) },
  2: { marginLeft: spacing(12) },
};

interface SkeletonRow {
  indent: number;
}

const skeletonRows: SkeletonRow[] = [
  { indent: 0 },
  { indent: 0 },
  { indent: 0 },
  { indent: 1 },
  { indent: 2 },
  { indent: 2 },
  { indent: 2 },
  { indent: 0 },
];

export const FilesTreeSkeleton = memo(() => {
  return (
    <div css={containerStyle}>
      {skeletonRows.map((row, index) => (
        <div key={index} css={[skeletonRowStyle, indentStyles[row.indent]]}>
          <Skeleton size={20} />
        </div>
      ))}
    </div>
  );
});
