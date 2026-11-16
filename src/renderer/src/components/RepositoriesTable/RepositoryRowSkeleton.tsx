// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { Skeleton } from "@epicgames/eds-react";
import { spacing } from "@renderer/theme/spacing";
import {
  tableFirstRowStyle,
  tableLastRowStyle,
  tableRowStyle,
  type CssProps,
} from "@renderer/theme/styles";
import { memo } from "react";

const cellStyle: CssProps = {
  padding: spacing(2),
};

const skeletonRightStyle: CssProps = {
  display: "flex",
  justifyContent: "flex-end",
};

const skeletonNameStyle: CssProps = {
  width: "200px",
};

const skeletonServerStyle: CssProps = {
  width: "60px",
};

const skeletonDateStyle: CssProps = {
  width: "120px",
};

const skeletonCloneCountStyle: CssProps = {
  width: "100%",
};

interface IRepositoryRowSkeletonProps {
  isFirst?: boolean;
  isLast?: boolean;
  showServerColumn?: boolean;
  hasCloneColumn?: boolean;
  hasCloneCountColumn?: boolean;
  hasHoverActionsColumn?: boolean;
  rowCss?: CssProps;
}

export const RepositoryRowSkeleton = memo(function RepositoryRowSkeleton({
  isFirst,
  isLast,
  showServerColumn = true,
  hasCloneColumn = false,
  hasCloneCountColumn = false,
  hasHoverActionsColumn = false,
  rowCss,
}: IRepositoryRowSkeletonProps) {
  return (
    <div
      css={[
        rowCss ?? tableRowStyle,
        isFirst && tableFirstRowStyle,
        isLast && tableLastRowStyle,
      ]}
    >
      <div css={cellStyle}>
        <Skeleton size={14} css={skeletonNameStyle} />
      </div>
      {showServerColumn && (
        <div css={[cellStyle, skeletonRightStyle]}>
          <Skeleton size={14} css={skeletonServerStyle} />
        </div>
      )}
      {hasCloneColumn && (
        <div css={[cellStyle, skeletonRightStyle]}>
          {hasCloneCountColumn && (
            <Skeleton size={14} css={skeletonCloneCountStyle} />
          )}
        </div>
      )}
      <div css={[cellStyle, skeletonRightStyle]}>
        <Skeleton size={14} css={skeletonDateStyle} />
      </div>
      {hasHoverActionsColumn && <div css={cellStyle} />}
    </div>
  );
});
