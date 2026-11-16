// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  ChevronDownIcon,
  ChevronUpIcon,
  Text,
  themeVars,
} from "@epicgames/eds-react";
import { spacing } from "@renderer/theme/spacing";
import { type CssProps } from "@renderer/theme/styles";
import { formatDate } from "@renderer/utils/formatDate";
import { formatFileSize } from "@renderer/utils/formatFileSize";
import { memo, useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import type { FileMetadata } from "@renderer/state/actions/filesTreeLoadFile";

const containerStyle: CssProps = {
  flexShrink: 0,
  backgroundColor: themeVars.color.background.elevated.medium,
  borderTop: `1px solid ${themeVars.color.border.strong.default}`,
};

const headerStyle: CssProps = {
  display: "flex",
  alignItems: "center",
  gap: themeVars.size.dimension[8],
  padding: spacing(1, 2),
  userSelect: "none",
  cursor: "pointer",
};

const metadataColumnStyle: CssProps = {
  display: "flex",
  flexDirection: "column",
  gap: 0,
  padding: 0,
  backgroundColor: themeVars.color.background.elevated.medium,
  "& > div:nth-of-type(odd)": {
    backgroundColor: themeVars.color.background.default,
  },
  "& > div:nth-of-type(even)": {
    backgroundColor: themeVars.color.background.elevated.medium,
  },
};

const metadataRowStyle: CssProps = {
  display: "flex",
  justifyContent: "space-between",
  gap: themeVars.size.dimension[8],
  padding: spacing(1, 8),
};

export interface IConflictingTextFileSummaryConnectedProps {
  data: {
    size?: number;
    metadata?: FileMetadata | null;
  };
  stopPropagation?: boolean;
}

export const ConflictingTextFileSummaryConnected = memo(
  ({
    data,
    stopPropagation = true,
  }: IConflictingTextFileSummaryConnectedProps) => {
    const { t } = useTranslation();
    const [isExpanded, setIsExpanded] = useState(false);

    const revisionText = useMemo(() => {
      if (!data.metadata?.revisionHash) {
        return "-";
      }
      const shortRevision = data.metadata.revisionHash.substring(0, 8);
      const revisionNumberSuffix =
        data.metadata.revisionNumber !== null
          ? ` (#${data.metadata.revisionNumber})`
          : "";
      return `${shortRevision}${revisionNumberSuffix}`;
    }, [data.metadata?.revisionHash, data.metadata?.revisionNumber]);

    const modifiedText = useMemo(() => {
      if (data.metadata?.timestamp) {
        return formatDate(new Date(data.metadata.timestamp));
      }
      return "-";
    }, [data.metadata?.timestamp]);

    const handleToggle = useCallback(
      (e: React.MouseEvent) => {
        if (stopPropagation) {
          e.stopPropagation();
        }
        setIsExpanded((prev) => !prev);
      },
      [stopPropagation]
    );

    return (
      <div css={containerStyle} onClick={handleToggle}>
        <div css={headerStyle}>
          {isExpanded ? (
            <ChevronUpIcon size={12} />
          ) : (
            <ChevronDownIcon size={12} />
          )}
          <Text variant="uiXS">{t("summary")}</Text>
        </div>
        {isExpanded && (
          <div css={metadataColumnStyle}>
            <div css={metadataRowStyle}>
              <Text variant="uiXS">{t("size")}:</Text>
              <Text variant="uiXS">{formatFileSize(data.size)}</Text>
            </div>
            {data.metadata && (
              <>
                <div css={metadataRowStyle}>
                  <Text variant="uiXS">{t("revision")}:</Text>
                  <Text variant="uiXS">{revisionText}</Text>
                </div>
                <div css={metadataRowStyle}>
                  <Text variant="uiXS">{t("modified")}:</Text>
                  <Text variant="uiXS">{modifiedText}</Text>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    );
  }
);

ConflictingTextFileSummaryConnected.displayName =
  "ConflictingTextFileSummaryConnected";
