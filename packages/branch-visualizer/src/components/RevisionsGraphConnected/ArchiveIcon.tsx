// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { useCallback } from "react";
import { useTranslation } from "react-i18next";

import i18nInstance from "../../config/i18n";
import {
  ARCHIVE_CONNECTOR_STROKE_WIDTH,
  archiveIconGeometry,
} from "../../utils/graph/appearance/elementProps";
import {
  ARCHIVE_BADGE_FILL,
  ARCHIVE_BADGE_FONT_SIZE,
  ARCHIVE_BADGE_RADIUS,
  ARCHIVE_BADGE_TEXT_COLOR,
  ARCHIVE_ICON_FILL,
  ARCHIVE_ICON_STROKE,
  BASE_SCALE,
  CANVAS_BACKGROUND_COLOR,
  SYNCED_DOT_COLOR,
  SYNCED_DOT_RADIUS_ICON,
  SYNCED_DOT_STROKE_WIDTH,
} from "../../utils/graph/constants";

import type { IArchiveIcon } from "../../types/types";
import type { IRenderArchiveIcon } from "../../utils/graph/renderTypes";
import type { LoreBranchListEntryEventData } from "@lore-vcs/sdk/types/events";

const GLYPH_BAR_PATH = "M0.75 3V1.5H11.25V3H0.75Z";
const GLYPH_BODY_PATH =
  "M1.5 3.75V10.5H10.5V3.75H1.5ZM7.5 6.75H4.5C4.30109 6.75 4.11032 6.67098 3.96967 6.53033C3.82902 6.38968 3.75 6.19891 3.75 6C3.75 5.80109 3.82902 5.61032 3.96967 5.46967C4.11032 5.32902 4.30109 5.25 4.5 5.25H7.5C7.69891 5.25 7.88968 5.32902 8.03033 5.46967C8.17098 5.61032 8.25 5.80109 8.25 6C8.25 6.19891 8.17098 6.38968 8.03033 6.53033C7.88968 6.67098 7.69891 6.75 7.5 6.75Z";

export interface IArchiveIconProps {
  icon: IRenderArchiveIcon;
  archivedBranches: Record<string, LoreBranchListEntryEventData>;
  onClick: (icon: IArchiveIcon, event: React.MouseEvent) => void;
  laneY?: number;
}

export const ArchiveIcon = ({
  icon,
  archivedBranches,
  onClick,
  laneY = 0,
}: IArchiveIconProps) => {
  const { t } = useTranslation(undefined, { i18n: i18nInstance });

  const tooltipNames = icon.branchIds.map((id) =>
    t("archive.displayName", { name: archivedBranches[id]?.name ?? id })
  );

  const handleClick = useCallback(
    (event: React.MouseEvent) => onClick(icon, event),
    [icon, onClick]
  );
  const { transform, parts } = archiveIconGeometry(icon, laneY);

  return (
    <g
      className="pos archive-icon"
      data-archive-icon=""
      data-branch-names={JSON.stringify(tooltipNames)}
      style={{ cursor: "pointer", transform }}
      onClick={handleClick}
    >
      <line
        x1={parts.connectorTop.x}
        y1={parts.connectorTop.y}
        x2={parts.connectorBottom.x}
        y2={parts.connectorBottom.y}
        stroke={ARCHIVE_ICON_STROKE}
        strokeWidth={ARCHIVE_CONNECTOR_STROKE_WIDTH}
      />
      <rect
        className="archive-box"
        x={parts.box.x}
        y={parts.box.y}
        width={parts.box.width}
        height={parts.box.height}
        rx={parts.box.rx}
        fill={ARCHIVE_ICON_FILL}
        stroke={ARCHIVE_ICON_STROKE}
        strokeWidth={ARCHIVE_CONNECTOR_STROKE_WIDTH}
      />
      <svg
        x={parts.glyph.x}
        y={parts.glyph.y}
        width={parts.glyph.size}
        height={parts.glyph.size}
        viewBox="0 0 12 12"
        overflow="visible"
        className="archive-glyph"
      >
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d={GLYPH_BAR_PATH}
          fill={ARCHIVE_ICON_STROKE}
        />
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d={GLYPH_BODY_PATH}
          fill={ARCHIVE_ICON_STROKE}
        />
      </svg>
      {icon.showSyncedDot && (
        <circle
          cx={parts.syncedDot.x}
          cy={parts.syncedDot.y}
          r={SYNCED_DOT_RADIUS_ICON / BASE_SCALE}
          fill={SYNCED_DOT_COLOR}
          stroke={CANVAS_BACKGROUND_COLOR}
          strokeWidth={SYNCED_DOT_STROKE_WIDTH / BASE_SCALE}
        />
      )}
      {icon.branchIds.length > 1 && (
        <g>
          <circle
            cx={parts.badge.x}
            cy={parts.badge.y}
            r={ARCHIVE_BADGE_RADIUS / BASE_SCALE}
            fill={ARCHIVE_BADGE_FILL}
          />
          <text
            x={parts.badge.x}
            y={parts.badge.y}
            fill={ARCHIVE_BADGE_TEXT_COLOR}
            fontFamily="Roboto, sans-serif"
            fontSize={ARCHIVE_BADGE_FONT_SIZE / BASE_SCALE}
            fontWeight={700}
            textAnchor="middle"
            dominantBaseline="central"
          >
            {icon.branchIds.length}
          </text>
        </g>
      )}
    </g>
  );
};
