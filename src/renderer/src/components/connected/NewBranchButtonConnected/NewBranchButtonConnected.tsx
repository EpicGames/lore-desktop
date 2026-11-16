// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { Button, PlusIcon, Tooltip } from "@epicgames/eds-react";
import { useAppDispatch, useAppSelector } from "@renderer/state/hooks";
import { lastLoadedRepositoryHasConflictsSelector } from "@renderer/state/selectors/lastLoadedRepositoryHasConflictsSelector";
import { lastLoadedRepositoryIdSelector } from "@renderer/state/selectors/lastLoadedRepositorySelector";
import { buildBranchCreateUrl } from "@renderer/utils/urlHelpers";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { push } from "redux-first-history";

export const NewBranchButtonConnected = () => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();

  const repositoryId = useAppSelector(lastLoadedRepositoryIdSelector);
  const hasConflicts = useAppSelector(lastLoadedRepositoryHasConflictsSelector);

  const handleNewBranchButtonClick = useCallback(() => {
    if (repositoryId) {
      dispatch(push(buildBranchCreateUrl(repositoryId)));
    }
  }, [dispatch, repositoryId]);

  return (
    <Tooltip
      label={t("branches.cta.tooltip.stagedFiles")}
      disabled={!hasConflicts}
    >
      <Button
        icon={<PlusIcon />}
        onClick={handleNewBranchButtonClick}
        disabled={hasConflicts}
      >
        {t("branches.button.createNew")}
      </Button>
    </Tooltip>
  );
};
