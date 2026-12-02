// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";

import { posTransform } from "../../utils/graph/appearance/elementProps";
import { BASE_SCALE, GRAPH_FONT_FAMILY } from "../../utils/graph/constants";
import { measureLabelWidth } from "../../utils/graph/measureLabelWidth";
import { truncateLabelText } from "../../utils/graph/truncateLabelText";

import type { ILabelAppearance } from "../../utils/graph/appearance/labelAppearance";
import type { CSSProperties } from "react";

export interface IBranchLabelProps {
  appearance: ILabelAppearance;
  x: number;
  y: number;
  maxWidth: number;
  laneY?: number;
  onClick?: (event: React.MouseEvent) => void;
  onRightClick?: (event: React.MouseEvent) => void;
  onDoubleClick?: (event: React.MouseEvent) => void;
}

const BRANCH_NAME_FONT_SIZE = 12;
const BRANCH_NAME_Y_OFFSET = 3;
const BRANCHNAME_TAG_PADDING = 2;
const TEXT_NODE_HEIGHT = BRANCH_NAME_FONT_SIZE * 1.25;

const CHECK_SIZE = 12;
const CHECK_GAP = 4;
const ICON_EXTENT = CHECK_GAP + CHECK_SIZE;
const CHECK_PATH = "M14.5 4.5L6.5 12.5L2.5 8.5";
const EYE_OUTLINE_PATH =
  "M8.083 4c-4.5 0-7.5 4.5-7.5 4.5s3 4.5 7.5 4.5 7.5-4.5 7.5-4.5-3-4.5-7.5-4.5Z";

const BRANCH_NAME_FONT = `${BRANCH_NAME_FONT_SIZE}px ${GRAPH_FONT_FAMILY}`;

export const BranchLabel = ({
  appearance,
  x,
  y,
  maxWidth,
  laneY = 0,
  onClick,
  onRightClick,
  onDoubleClick,
}: IBranchLabelProps) => {
  const {
    vars,
    attrs,
    displayedName: branchName,
    showSyncedCheck,
    showViewedEye,
  } = appearance;
  const clipId = useId();
  const textNodeRef = useRef<SVGTextElement>(null);
  const [textNodeWidth, setTextNodeWidth] = useState(0);

  const hasIcon = showSyncedCheck || showViewedEye;

  // The icon is dropped when the gap cannot hold it next to at least an ellipsis.
  const { displayText, showIcon } = useMemo(() => {
    if (maxWidth <= 0 || !branchName) {
      return { displayText: maxWidth <= 0 ? "" : branchName, showIcon: false };
    }
    const measure = (text: string) => measureLabelWidth(text, BRANCH_NAME_FONT);
    const innerWidth = Math.max(0, maxWidth - 2 * BRANCHNAME_TAG_PADDING);
    const widthBesideIcon = innerWidth - ICON_EXTENT;
    if (hasIcon) {
      const text = truncateLabelText(branchName, widthBesideIcon, measure);
      if (measure(text) <= widthBesideIcon) {
        return { displayText: text, showIcon: true };
      }
    }
    return {
      displayText: truncateLabelText(branchName, innerWidth, measure),
      showIcon: false,
    };
  }, [maxWidth, branchName, hasIcon]);

  const iconExtent = showIcon ? ICON_EXTENT : 0;
  const availableTextWidth = Math.max(
    0,
    maxWidth - 2 * BRANCHNAME_TAG_PADDING - iconExtent
  );

  useLayoutEffect(() => {
    if (textNodeRef.current) {
      if (maxWidth < 0) {
        return;
      }
      setTextNodeWidth(
        Math.floor(
          Math.min(
            textNodeRef.current.getComputedTextLength(),
            availableTextWidth
          )
        )
      );
    }
  }, [maxWidth, branchName, availableTextWidth]);

  if (!branchName) {
    return null;
  }

  const tagHeight = TEXT_NODE_HEIGHT + 2 * BRANCHNAME_TAG_PADDING;
  const tagYOffset =
    -TEXT_NODE_HEIGHT / 2 - BRANCHNAME_TAG_PADDING - BRANCH_NAME_Y_OFFSET / 2;
  const tagWidth = textNodeWidth + 2 * BRANCHNAME_TAG_PADDING + iconExtent;
  const textX = -tagWidth / 2 + BRANCHNAME_TAG_PADDING;
  const checkX = textX + textNodeWidth + CHECK_GAP;
  const checkY = tagYOffset + (tagHeight - CHECK_SIZE) / 2;

  return (
    <g
      className="label pos"
      style={{ ...vars, transform: posTransform(x, y, laneY) } as CSSProperties}
      {...attrs}
    >
      <g transform={`scale(${1 / BASE_SCALE})`}>
        <defs>
          <clipPath id={clipId}>
            <rect
              x={-maxWidth / 2}
              y={tagYOffset}
              width={maxWidth}
              height={tagHeight}
              rx={3}
            />
          </clipPath>
        </defs>
        <g clipPath={`url(#${clipId})`} data-branch-name={branchName}>
          {textNodeWidth > 0 && TEXT_NODE_HEIGHT > 0 && (
            <rect
              transform={`translate(${-tagWidth / 2}, ${tagYOffset})`}
              width={tagWidth}
              height={tagHeight}
              rx={3}
              onClick={onClick}
              onContextMenu={onRightClick}
              onDoubleClick={onDoubleClick}
            />
          )}
          <text
            ref={textNodeRef}
            transform={`translate(${textX}, ${BRANCH_NAME_Y_OFFSET})`}
            fontSize={BRANCH_NAME_FONT_SIZE}
            style={{ pointerEvents: "none" }}
          >
            {displayText}
          </text>
          {showSyncedCheck && showIcon && textNodeWidth > 0 && (
            <svg
              className="label-check"
              x={checkX}
              y={checkY}
              width={CHECK_SIZE}
              height={CHECK_SIZE}
              viewBox="0 0 16 16"
              style={{ pointerEvents: "none" }}
            >
              <path
                d={CHECK_PATH}
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
            </svg>
          )}
          {showViewedEye && showIcon && textNodeWidth > 0 && (
            <svg
              className="label-check"
              data-icon="eye"
              x={checkX}
              y={checkY}
              width={CHECK_SIZE}
              height={CHECK_SIZE}
              viewBox="0 0 17 16"
              style={{ pointerEvents: "none" }}
            >
              <path
                d={EYE_OUTLINE_PATH}
                strokeWidth={0.971}
                strokeMiterlimit={10}
                fill="none"
              />
              <circle
                cx={8.103}
                cy={8.5}
                r={1.25}
                strokeWidth={2.5}
                fill="none"
              />
            </svg>
          )}
        </g>
      </g>
    </g>
  );
};
