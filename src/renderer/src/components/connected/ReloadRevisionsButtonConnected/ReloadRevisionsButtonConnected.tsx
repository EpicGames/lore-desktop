// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { ArrowRotateRightIcon, Button, Tooltip } from "@epicgames/eds-react";
import { loreRevisionHistory } from "@renderer/state/actions/loreRevisionHistory";
import { useAppDispatch, useAppSelector } from "@renderer/state/hooks";
import {
  lastLoadedRepositoryIdSelector,
  lastLoadedRepositoryIsLocalOnlySelector,
  lastLoadedRepositoryRepositoryPathSelector,
} from "@renderer/state/selectors/lastLoadedRepositorySelector";
import { revisionsHistorySelectedBranchIdSelector } from "@renderer/state/selectors/revisionsHistorySelectedBranchIdSelector";
import { clearBranchRevisions } from "@renderer/state/slices/revisionsSlice";
import { cancelReads } from "@renderer/utils/loreReadCancellation";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";

export const ReloadRevisionsButtonConnected = () => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const repositoryId = useAppSelector(lastLoadedRepositoryIdSelector);
  const repositoryPath = useAppSelector(
    lastLoadedRepositoryRepositoryPathSelector
  );
  const isLocalOnly =
    useAppSelector(lastLoadedRepositoryIsLocalOnlySelector) ?? false;
  // The revisions dropdown can override the top-bar branch; reload must target
  // the branch the list is actually showing.
  const selectedBranchId = useAppSelector(
    revisionsHistorySelectedBranchIdSelector
  );

  const onButtonClick = useCallback(() => {
    if (repositoryId && repositoryPath && selectedBranchId) {
      // Cancel in-flight page reads so the old stream stops landing entries
      // and releases its queue slot before the new fetches start.
      cancelReads(
        "revisionHistory",
        (read) => read.surface === "revisionsPage"
      );
      // Explicit reload: hard-clear the bucket so the user sees a full reset.
      dispatch(
        clearBranchRevisions({
          repositoryId,
          branchId: selectedBranchId,
        })
      );
      dispatch(
        loreRevisionHistory({
          globalArgs: {
            local: true,
            remote: false,
          },
          path: repositoryPath,
          repositoryId,
          branch: selectedBranchId,
          force: true,
          // Toast only if slow; see RevisionsHistoryConnected.
          showDeferredProgress: true,
          // Only this branch's own revisions, not inherited parent ancestry.
          onlyBranch: true,
          surface: "revisionsPage",
        })
      );
      // Local-only repos have no remote; skip the remote fetch (fails on localhost).
      if (!isLocalOnly) {
        dispatch(
          loreRevisionHistory({
            globalArgs: {
              local: false,
              remote: true,
            },
            path: repositoryPath,
            repositoryId,
            branch: selectedBranchId,
            force: true,
            showProgress: true,
            onlyBranch: true,
            surface: "revisionsPage",
          })
        );
      }
    }
  }, [dispatch, repositoryId, repositoryPath, isLocalOnly, selectedBranchId]);

  return (
    <Tooltip label={t("revisions.reloadButtonTooltip")}>
      <Button
        icon={<ArrowRotateRightIcon />}
        variant="ghost"
        size="sm"
        onClick={onButtonClick}
      />
    </Tooltip>
  );
};
