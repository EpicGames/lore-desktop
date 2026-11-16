// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { css, keyframes } from "@emotion/react";
import { Text, themeVars } from "@epicgames/eds-react";
import { memo } from "react";
import { useTranslation } from "react-i18next";
import { shallowEqual } from "react-redux";

import i18nInstance from "../config/i18n";
import { useAppSelector } from "../state/hooks";
import { selectAllBranchRevisionsLoaded } from "../state/selectors/selectAllBranchRevisionsLoaded";
import { selectBranchRefreshProgress } from "../state/selectors/selectBranchRefreshProgress";
import { selectBranchRevisionsLoadProgress } from "../state/selectors/selectBranchRevisionsLoadProgress";
import { selectCurrentBranchRevisionsLoaded } from "../state/selectors/selectCurrentBranchRevisionsLoaded";
import { selectLanguageReceived } from "../state/selectors/selectLanguage";
import { selectParentFetchProgress } from "../state/selectors/selectParentFetchProgress";
import { spacing } from "../theme/spacing";
import {
  BOTTOM_OVERLAY_INSET_PX,
  BRANCH_LOAD_PROGRESS_BOTTOM_PX,
} from "../utils/graph/constants";

const spin = keyframes`
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
`;

// Above the graph but below LoadingOverlay (100) so the blocking overlay still
// covers the pill before the current branch is revealed. Sits one slot up from
// the floor of the bottom-right stack to clear the zoom and focus controls.
const pillStyles = css({
  position: "absolute",
  bottom: BRANCH_LOAD_PROGRESS_BOTTOM_PX,
  right: BOTTOM_OVERLAY_INSET_PX,
  zIndex: 20,
  pointerEvents: "none",
  display: "flex",
  alignItems: "center",
  gap: spacing(2),
  padding: spacing(2),
  backgroundColor: themeVars.color.background.elevated.high,
  borderRadius: spacing(4),
  color: "#e0e0e0",
});

const spinnerStyles = css({
  width: "12px",
  height: "12px",
  border: "2px solid rgba(255, 255, 255, 0.2)",
  borderTop: "2px solid #0078d4",
  borderRadius: "50%",
  animation: `${spin} 0.8s linear infinite`,
  flexShrink: 0,
});

const progressStyles = css({
  fontVariantNumeric: "tabular-nums",
});

// Selects its own data so progress ticks re-render only this pill, never the
// graph tree above it.
export const BranchLoadProgress = memo(function BranchLoadProgress() {
  const { t } = useTranslation(undefined, { i18n: i18nInstance });
  const languageReceived = useAppSelector(selectLanguageReceived);
  const currentBranchLoaded = useAppSelector(
    selectCurrentBranchRevisionsLoaded
  );
  const allRevisionsLoaded = useAppSelector(selectAllBranchRevisionsLoaded);
  const loadProgress = useAppSelector(
    selectBranchRevisionsLoadProgress,
    shallowEqual
  );
  const refreshProgress = useAppSelector(
    selectBranchRefreshProgress,
    shallowEqual
  );
  const parentProgress = useAppSelector(
    selectParentFetchProgress,
    shallowEqual
  );

  const showRefresh = refreshProgress.total > 0;
  const showInitialTail = currentBranchLoaded && !allRevisionsLoaded;
  // Lowest priority: the parent-backfill tail only surfaces once the branch
  // walks are quiet, so it never hides a more urgent count.
  const showParents = parentProgress.total > 0;
  if (!showRefresh && !showInitialTail && !showParents) return null;

  const messageKey = showRefresh
    ? "loading.branchesUpdating"
    : showInitialTail
      ? "loading.branchesProgress"
      : "loading.parentsResolving";
  const values = showRefresh
    ? refreshProgress
    : showInitialTail
      ? loadProgress
      : {
          done: parentProgress.total - parentProgress.pending,
          total: parentProgress.total,
        };

  return (
    <div css={pillStyles} role="status" data-testid="branch-load-progress">
      <div css={spinnerStyles} />
      {languageReceived && (
        <Text variant="uiMD" css={progressStyles}>
          {t(messageKey, values)}
        </Text>
      )}
    </div>
  );
});
