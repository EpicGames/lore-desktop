// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { css } from "@emotion/react";
import { IconButton, Tooltip, themeVars } from "@epicgames/eds-react";
import { useTranslation } from "react-i18next";

import { getZoomTooltipKeys } from "./getZoomTooltipKeys";
import i18nInstance from "../../config/i18n";
import { spacing } from "../../theme/spacing";
import { BOTTOM_OVERLAY_INSET_PX } from "../../utils/graph/constants";

export interface IZoomControlsProps {
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFocus: () => void;
  canZoomIn: boolean;
  canZoomOut: boolean;
}

const containerCss = css({
  position: "absolute",
  bottom: BOTTOM_OVERLAY_INSET_PX,
  right: BOTTOM_OVERLAY_INSET_PX,
  display: "inline-flex",
  padding: spacing(0.5, 1),
  justifyContent: "center",
  alignItems: "center",
  gap: 3.5,
  borderRadius: spacing(0.5),
  backgroundColor: "#242424",
});

const buttonCss = css({
  backgroundColor: "transparent",
  border: "none",
  padding: 0,
  borderRadius: spacing(0.5),
  transition: "background-color 0.15s",
  "&:hover:not(:disabled)": {
    backgroundColor: "rgba(255, 255, 255, 0.1)",
  },
  "&:disabled": {
    opacity: 0.4,
  },
});

const dividerCss = css({
  width: spacing(0.25),
  height: spacing(4),
  backgroundColor: themeVars.color.neutral["150"],
  flexShrink: 0,
});

const ZoomInIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M5.5 11.7002L2.15002 15.0498C1.85118 15.0017 1.58058 14.8451 1.39001 14.6099C1.15023 14.4233 0.992374 14.151 0.949951 13.8501L4.30005 10.5L5.5 11.7002Z"
      fill="#C0C0C0"
    />
    <path
      d="M8.5 12.5C11.2614 12.5 13.5 10.2614 13.5 7.5C13.5 4.73858 11.2614 2.5 8.5 2.5C5.73858 2.5 3.5 4.73858 3.5 7.5C3.5 10.2614 5.73858 12.5 8.5 12.5Z"
      stroke="#C0C0C0"
      strokeMiterlimit="10"
    />
    <path
      d="M10.5 7.5H6.5"
      stroke="#C0C0C0"
      strokeWidth="1.5"
      strokeMiterlimit="10"
      strokeLinecap="round"
    />
    <path
      d="M8.5 5.5V9.5"
      stroke="#C0C0C0"
      strokeWidth="1.5"
      strokeMiterlimit="10"
      strokeLinecap="round"
    />
  </svg>
);

const ZoomOutIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M5.5 11.7002L2.15002 15.0498C1.85118 15.0017 1.58058 14.8451 1.39001 14.6099C1.15023 14.4233 0.992374 14.151 0.949951 13.8501L4.30005 10.5L5.5 11.7002Z"
      fill="#C0C0C0"
    />
    <path
      d="M8.5 12.5C11.2614 12.5 13.5 10.2614 13.5 7.5C13.5 4.73858 11.2614 2.5 8.5 2.5C5.73858 2.5 3.5 4.73858 3.5 7.5C3.5 10.2614 5.73858 12.5 8.5 12.5Z"
      stroke="#C0C0C0"
      strokeMiterlimit="10"
    />
    <path
      d="M10.5 7.5H6.5"
      stroke="#C0C0C0"
      strokeWidth="1.5"
      strokeMiterlimit="10"
      strokeLinecap="round"
    />
  </svg>
);

const FocusIcon = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
    <path
      d="M1 13H3V14H0V11H1V13ZM14 14H11V13H13V11H14V14ZM3 1H1V3H0V0H3V1ZM14 3H13V1H11V0H14V3Z"
      fill="#C0C0C0"
    />
    <path
      d="M11 7.99023L7.62012 7.71973L9.58984 11.8096L8.12012 12.5195L6.12988 8.38965L4.08984 11.21L4 2L11 7.99023Z"
      fill="#C0C0C0"
    />
  </svg>
);

export const ZoomControls = ({
  onZoomIn,
  onZoomOut,
  onFocus,
  canZoomIn,
  canZoomOut,
}: IZoomControlsProps) => {
  const { t } = useTranslation(undefined, { i18n: i18nInstance });

  const { zoomIn: zoomInLabel, zoomOut: zoomOutLabel } = getZoomTooltipKeys(
    canZoomIn,
    canZoomOut
  );

  return (
    <div css={containerCss}>
      <Tooltip label={t(zoomInLabel)}>
        <IconButton
          variant="ghost"
          size="sm"
          css={buttonCss}
          onClick={onZoomIn}
          disabled={!canZoomIn}
          aria-label="Zoom In"
          icon={<ZoomInIcon />}
        />
      </Tooltip>
      <div css={dividerCss} />
      <Tooltip label={t(zoomOutLabel)}>
        <IconButton
          variant="ghost"
          size="sm"
          css={buttonCss}
          onClick={onZoomOut}
          disabled={!canZoomOut}
          aria-label="Zoom Out"
          icon={<ZoomOutIcon />}
        />
      </Tooltip>
      <div css={dividerCss} />
      <Tooltip label={t("zoomControls.focusRevision")}>
        <IconButton
          variant="ghost"
          size="sm"
          css={buttonCss}
          onClick={onFocus}
          aria-label="Focus on current revision"
          icon={<FocusIcon />}
        />
      </Tooltip>
    </div>
  );
};
