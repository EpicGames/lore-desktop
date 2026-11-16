// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { Button, Tooltip } from "@epicgames/eds-react";
import { useAppDispatch, useAppSelector } from "@renderer/state/hooks";
import { hasModifiedFilesSelector } from "@renderer/state/selectors/lastLoadedRepositoryChangesFileTreeSelector";
import {
  currentRepositoryIsScanInProgressSelector,
  lastLoadedRepositoryIdSelector,
} from "@renderer/state/selectors/lastLoadedRepositorySelector";
import { spacing } from "@renderer/theme/spacing";
import { buildSubmitFlowUrl } from "@renderer/utils/urlHelpers";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { push } from "redux-first-history";

import type { CssProps } from "@renderer/theme/styles";

const submitFlowButtonWrapperStyle: CssProps = {
  padding: spacing(2),
};

const submitFlowButtonStyle: CssProps = {
  width: "100%",
};

export const SubmitFlowButtonConnected = () => {
  const dispatch = useAppDispatch();
  const { t } = useTranslation();

  const hasModifiedFiles = useAppSelector(hasModifiedFilesSelector);
  const repositoryId = useAppSelector(lastLoadedRepositoryIdSelector);
  const isScanInProgress = useAppSelector(
    currentRepositoryIsScanInProgressSelector
  );

  const onCommitButtonClick = useCallback(() => {
    if (repositoryId) {
      dispatch(push(buildSubmitFlowUrl(repositoryId)));
    }
  }, [dispatch, repositoryId]);

  if (!hasModifiedFiles) {
    return null;
  }

  return (
    <div css={submitFlowButtonWrapperStyle}>
      <Tooltip
        label={t("scanInProgress.button.tooltip")}
        disabled={!isScanInProgress}
      >
        <div style={{ cursor: isScanInProgress ? "not-allowed" : "auto" }}>
          <Button
            css={submitFlowButtonStyle}
            disabled={isScanInProgress}
            onClick={onCommitButtonClick}
          >
            {t("commit.changes")}
          </Button>
        </div>
      </Tooltip>
    </div>
  );
};
