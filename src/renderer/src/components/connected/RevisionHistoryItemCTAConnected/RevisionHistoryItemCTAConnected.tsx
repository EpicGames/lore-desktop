// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  ArrowsRotateRightIcon,
  EDSProvider,
  highDensityThemeClass,
  IconButton,
  StackedSquaresIcon,
  Text,
  themeVars,
  Tooltip,
} from "@epicgames/eds-react";
import { confirmAndSyncToRevision } from "@renderer/state/actions/confirmAndSyncToRevision";
import { useAppDispatch, useAppSelector } from "@renderer/state/hooks";
import { lastLoadedRepositoryHasConflictsSelector } from "@renderer/state/selectors/lastLoadedRepositoryHasConflictsSelector";
import { lastLoadedRepositoryRevisionSelector } from "@renderer/state/selectors/lastLoadedRepositorySelector";
import { spacing } from "@renderer/theme/spacing";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";

import type { LoreRevisionHistoryEntryEventData } from "@lore-vcs/sdk/types/events";
import type { RevisionHistoryMetadataResolved } from "@renderer/state/selectors/lastLoadedRepositoryRevisionsSelector";
import type { CssProps } from "@renderer/theme/styles";
import type React from "react";

const ctaRowStyle: CssProps = {
  display: "flex",
  alignItems: "center",
  flexWrap: "nowrap",
};

const iconButtonStyle: CssProps = {
  margin: spacing(0, 0.5),
  width: themeVars.size.dimension.px[24],
  height: themeVars.size.dimension.px[24],
};

export interface RevisionHistoryItemCTAProps {
  revision: LoreRevisionHistoryEntryEventData;
  metadata: RevisionHistoryMetadataResolved;
  // Branch-point row allows copy-to-clipboard only, no sync.
  isBranchPoint?: boolean;
}

export const RevisionHistoryItemCTAConnected = ({
  revision,
  metadata,
  isBranchPoint = false,
}: RevisionHistoryItemCTAProps) => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const currentRevision = useAppSelector(lastLoadedRepositoryRevisionSelector);
  const hasUnresolvedConflicts = useAppSelector(
    lastLoadedRepositoryHasConflictsSelector
  );

  const handleCopyToClipboard = useCallback(
    (e: React.MouseEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      e.currentTarget.blur();
      navigator.clipboard.writeText(revision.revision);
    },
    [revision.revision]
  );

  const handleSyncToRevision = useCallback(
    (e: React.MouseEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      e.currentTarget.blur();
      void dispatch(
        confirmAndSyncToRevision({
          revision: revision.revision,
          revisionNumber: revision.revisionNumber,
          title: metadata.title,
          branchId: metadata.branch,
        })
      )
        .unwrap()
        .catch((error) => {
          console.error((error as Error).message ?? String(error));
        });
    },
    [
      dispatch,
      metadata.branch,
      metadata.title,
      revision.revision,
      revision.revisionNumber,
    ]
  );

  // Hide sync on the current revision (already there) and on the branch-point row
  // (syncing to a parent revision is disallowed).
  const isCurrentRevision = currentRevision === revision.revision;
  const showSyncButton = !isCurrentRevision && !isBranchPoint;

  return (
    <Text variant="listMD" css={ctaRowStyle}>
      <EDSProvider themeClass={highDensityThemeClass}>
        <Tooltip label={t("revisions.cta.tooltip.copyToClipboard")}>
          <IconButton
            aria-label="copy-revision"
            variant="ghost"
            icon={<StackedSquaresIcon />}
            onClick={handleCopyToClipboard}
            round
            css={iconButtonStyle}
          />
        </Tooltip>
      </EDSProvider>
      {showSyncButton && (
        <EDSProvider themeClass={highDensityThemeClass}>
          <Tooltip
            label={
              hasUnresolvedConflicts
                ? t("revisions.cta.tooltip.syncToRevisionConflicts")
                : t("revisions.cta.tooltip.syncToRevision")
            }
          >
            <IconButton
              aria-label="sync-to-revision"
              variant="ghost"
              icon={<ArrowsRotateRightIcon />}
              onClick={handleSyncToRevision}
              round
              css={iconButtonStyle}
              disabled={hasUnresolvedConflicts}
            />
          </Tooltip>
        </EDSProvider>
      )}
    </Text>
  );
};
