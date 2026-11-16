// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  CONTEXT_MENU_BACKGROUND,
  CONTEXT_MENU_BORDER,
  CONTEXT_MENU_ICON_DEFAULT,
} from "./colors";
import { formatDateWithLocale } from "./formatDate";
import { useAppSelector } from "../../../state/hooks";
import { selectLocale } from "../../../state/selectors/selectLanguage";

import type { NodeClickContext } from "../../../types/contextMenu";
import type { CSSObject } from "@emotion/react";

const cardStyle: CSSObject = {
  boxSizing: "border-box",
  width: "263px",
  padding: "8px 0",
  background: CONTEXT_MENU_BACKGROUND,
  border: `1px solid ${CONTEXT_MENU_BORDER}`,
  borderRadius: "4px",
  fontFamily: "Roboto, sans-serif",
};

const columnStyle: CSSObject = {
  display: "flex",
  flexDirection: "column",
  gap: "8px",
  padding: "2px 12px 6px",
};

const ellipsisStyle: CSSObject = {
  minWidth: 0,
  overflow: "hidden",
  whiteSpace: "nowrap",
  textOverflow: "ellipsis",
};

const titleStyle: CSSObject = {
  display: "flex",
  fontSize: "13px",
  lineHeight: "18px",
  color: "#FFFFFF",
};

const titleSuffixStyle: CSSObject = {
  flexShrink: 0,
  whiteSpace: "nowrap",
};

const metaStyle: CSSObject = {
  display: "flex",
  flexDirection: "column",
  gap: "4px",
};

const authorRowStyle: CSSObject = {
  display: "flex",
  alignItems: "center",
  gap: "4px",
  minWidth: 0,
};

const avatarStyle: CSSObject = {
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  flexShrink: 0,
  width: "16px",
  height: "16px",
  borderRadius: "50%",
  fontSize: "10px",
  lineHeight: "16px",
  fontWeight: 500,
  color: "#FFFFFF",
};

const metaTextStyle: CSSObject = {
  fontSize: "11px",
  lineHeight: "14px",
  color: CONTEXT_MENU_ICON_DEFAULT,
};

const dateRowStyle: CSSObject = {
  display: "flex",
  alignItems: "center",
  gap: "6px",
  paddingLeft: "2px",
};

const calendarIconStyle: CSSObject = { flexShrink: 0 };

const messageStyle: CSSObject = {
  width: "100%",
  fontSize: "13px",
  lineHeight: "18px",
  color: CONTEXT_MENU_ICON_DEFAULT,
  wordBreak: "break-word",
  display: "-webkit-box",
  WebkitLineClamp: 3,
  WebkitBoxOrient: "vertical",
  overflow: "hidden",
};

const CalendarIcon = () => (
  <svg
    css={calendarIconStyle}
    width="12"
    height="12"
    viewBox="0 0 12 12"
    fill="none"
    aria-hidden="true"
  >
    <path
      fill={CONTEXT_MENU_ICON_DEFAULT}
      d="M8 0.625C8.20711 0.625 8.375 0.792893 8.375 1V1.625H9.25C9.87132 1.625 10.375 2.12868 10.375 2.75V9.25C10.375 9.87132 9.87132 10.375 9.25 10.375H2.75C2.12868 10.375 1.625 9.87132 1.625 9.25V2.75C1.625 2.12868 2.12868 1.625 2.75 1.625H3.625V1C3.625 0.792893 3.79289 0.625 4 0.625C4.20711 0.625 4.375 0.792893 4.375 1V1.625H7.625V1C7.625 0.792893 7.79289 0.625 8 0.625ZM2.375 9.25C2.375 9.45711 2.54289 9.625 2.75 9.625H9.25C9.45711 9.625 9.625 9.45711 9.625 9.25V4.625H2.375V9.25ZM3.625 2.375V3C3.625 3.20711 3.79289 3.375 4 3.375C4.20711 3.375 4.375 3.20711 4.375 3V2.375H3.625ZM7.625 2.375V3C7.625 3.20711 7.79289 3.375 8 3.375C8.20711 3.375 8.375 3.20711 8.375 3V2.375H7.625Z"
    />
  </svg>
);

export interface IRevisionContextMenuProps {
  context: NodeClickContext;
  onClose: () => void;
}

export const RevisionContextMenu = ({ context }: IRevisionContextMenuProps) => {
  const locale = useAppSelector(selectLocale);
  const { author, branch } = context.displayInfo;
  const metadata = context.revision.metadata;
  const message = metadata?.message || "No message";
  const timestamp = metadata?.timestamp
    ? formatDateWithLocale(new Date(metadata.timestamp), locale)
    : "Unknown time";

  return (
    <div role="tooltip" aria-label="Revision preview" css={cardStyle}>
      <div css={columnStyle}>
        <div css={titleStyle}>
          <span css={ellipsisStyle}>{branch.name}</span>
          <span
            css={titleSuffixStyle}
          >{`@${context.revision.revisionNumber}`}</span>
        </div>
        <div css={metaStyle}>
          <div css={authorRowStyle}>
            <div css={avatarStyle} style={{ background: author.avatarColor }}>
              {author.initial}
            </div>
            <span css={[metaTextStyle, ellipsisStyle]}>{author.name}</span>
          </div>
          <div css={dateRowStyle}>
            <CalendarIcon />
            <span css={metaTextStyle}>{timestamp}</span>
          </div>
        </div>
        <div css={messageStyle}>{message}</div>
      </div>
    </div>
  );
};
