// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { ArrowRotateRightIcon, Button, Tooltip } from "@epicgames/eds-react";
import { useAppDispatch, useAppSelector } from "@renderer/state/hooks";
import {
  dispatchBranchListRefresh,
  branchListRefreshRule,
} from "@renderer/state/middlewares/branchListRefreshRules";
import { lastLoadedRepositoryIsListingLocalSelector } from "@renderer/state/selectors/lastLoadedRepositoryBranchesSelectedFileSelector";
import {
  lastLoadedRepositoryBranchListStatusSelector,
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
  // A forced fetch bypasses loreQueue's dedup, so each click while the local
  // listing runs would queue another behind it. Remote is slow; it never gates.
  const isListingLocal = useAppSelector(
    lastLoadedRepositoryIsListingLocalSelector
  );

  // The button stays enabled while remote lists, so extra clicks would queue
  // one full forced remote stream each.
  const isListingRemote = useAppSelector(
    (state) =>
      lastLoadedRepositoryBranchListStatusSelector(state, "remote").listing
  );

  const onButtonClick = useCallback(() => {
    if (repositoryId && repositoryPath && selectedBranchId) {
      const rule = branchListRefreshRule("manual");
      dispatchBranchListRefresh(
        dispatch,
        { id: repositoryId, repositoryPath },
        isListingRemote ? { ...rule, remote: "none" } : rule,
        { showProgress: true }
      );
    }
  }, [
    dispatch,
    repositoryId,
    repositoryPath,
    selectedBranchId,
    isListingRemote,
  ]);

  return (
    <Tooltip label={t("branches.reloadButtonTooltip")}>
      <Button
        icon={<ArrowRotateRightIcon />}
        variant="ghost"
        size="sm"
        aria-label={t("branches.reloadButtonTooltip")}
        disabled={isListingLocal}
        onClick={onButtonClick}
      />
    </Tooltip>
  );
};
