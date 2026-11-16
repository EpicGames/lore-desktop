// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { ArrowRotateRightIcon, Button, Tooltip } from "@epicgames/eds-react";
import { loreBranchList } from "@renderer/state/actions/loreBranchList";
import { useAppDispatch, useAppSelector } from "@renderer/state/hooks";
import { lastLoadedRepositoryIsListingBranchesSelector } from "@renderer/state/selectors/lastLoadedRepositoryBranchesSelectedFileSelector";
import {
  lastLoadedRepositoryIdSelector,
  lastLoadedRepositoryRepositoryPathSelector,
} from "@renderer/state/selectors/lastLoadedRepositorySelector";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";

export const ReloadBranchesButtonConnected = () => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const repositoryId = useAppSelector(lastLoadedRepositoryIdSelector);
  const repositoryPath = useAppSelector(
    lastLoadedRepositoryRepositoryPathSelector
  );
  const selectedBranchId = useAppSelector(
    (state) => state.branches.selectedBranchId
  );
  // A forced fetch bypasses loreQueue's dedup, so each click while one runs
  // would queue another full listing behind it.
  const isListingBranches = useAppSelector(
    lastLoadedRepositoryIsListingBranchesSelector
  );

  const onButtonClick = useCallback(() => {
    if (repositoryId && repositoryPath && selectedBranchId) {
      dispatch(
        loreBranchList({
          path: repositoryPath,
          repositoryId,
          force: true,
          showProgress: true,
        })
      );
    }
  }, [dispatch, repositoryId, repositoryPath, selectedBranchId]);

  return (
    <Tooltip label={t("branches.reloadButtonTooltip")}>
      <Button
        icon={<ArrowRotateRightIcon />}
        variant="ghost"
        size="sm"
        aria-label={t("branches.reloadButtonTooltip")}
        disabled={isListingBranches}
        onClick={onButtonClick}
      />
    </Tooltip>
  );
};
