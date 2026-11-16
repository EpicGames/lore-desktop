// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { ProgressIndicator } from "@epicgames/eds-react";
import { ConflictsFlowSidebarConnected } from "@renderer/components/connected/ConflictsFlowSidebarConnected";
import { FilesTreeFileConnected } from "@renderer/components/connected/FilesTreeFileConnected";
import { repositoryContentStyle } from "@renderer/layouts/RepositoryRouteLayout";
import { SidebarLayout } from "@renderer/layouts/SidebarLayout";
import { useAppDispatch, useAppSelector } from "@renderer/state/hooks";
import { selectedFileDiffIsLoadingSelector } from "@renderer/state/selectors/lastLoadedRepositoryFileTreeSelectedFileSelector";
import { lastLoadedRepositoryHasActiveConflictResolutionSelector } from "@renderer/state/selectors/lastLoadedRepositoryHasActiveConflictResolutionSelector";
import { lastLoadedRepositoryHasConflictsSelector } from "@renderer/state/selectors/lastLoadedRepositoryHasConflictsSelector";
import {
  lastLoadedRepositoryBranchNameSelector,
  lastLoadedRepositoryIdSelector,
} from "@renderer/state/selectors/lastLoadedRepositorySelector";
import { centeredBoxStyle } from "@renderer/theme/styles";
import { buildFileBrowserUrl } from "@renderer/utils/urlHelpers";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { push } from "redux-first-history";

import type { CssProps } from "@renderer/theme/styles";

const progressIndicatorBoxWrapperStyle: CssProps = {
  height: "100%",
};

export const RepositoryConflictsPage = () => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const repositoryId = useAppSelector(lastLoadedRepositoryIdSelector);
  const branchName = useAppSelector(lastLoadedRepositoryBranchNameSelector);
  const hasConflicts = useAppSelector(lastLoadedRepositoryHasConflictsSelector);
  const hasActiveConflictResolution = useAppSelector(
    lastLoadedRepositoryHasActiveConflictResolutionSelector
  );
  const isMergingBranch = useAppSelector(
    (state) => state.branches.isMergingBranch
  );
  const expectedConflictsCount = useAppSelector(
    (state) => state.branches.expectedConflictsCount
  );
  const isFileLoading = useAppSelector(selectedFileDiffIsLoadingSelector);
  const isTreeLoading = useAppSelector(
    (state) => state.filesTree.isLoadingStagedFolders
  );

  const isMergingWithConflicts =
    isMergingBranch && (expectedConflictsCount ?? 0) > 0;

  // Redirect to file browser when no conflicts, no active merge, and no
  // mid-resolution. The last guard avoids redirecting mid-edit: editing a result
  // writes to disk, which can clear on-disk markers and flip flagConflict to false.
  useEffect(() => {
    if (
      repositoryId &&
      branchName &&
      !hasConflicts &&
      !isMergingWithConflicts &&
      !hasActiveConflictResolution
    ) {
      const url = buildFileBrowserUrl(repositoryId, branchName, "");
      dispatch(push(url));
    }
  }, [
    dispatch,
    repositoryId,
    branchName,
    hasConflicts,
    isMergingWithConflicts,
    hasActiveConflictResolution,
  ]);

  return (
    <div css={repositoryContentStyle}>
      <SidebarLayout sidebar={<ConflictsFlowSidebarConnected />}>
        {isFileLoading || isTreeLoading || isMergingWithConflicts ? (
          <div css={[centeredBoxStyle, progressIndicatorBoxWrapperStyle]}>
            <ProgressIndicator label={t("conflicts.loading")} />
          </div>
        ) : (
          <FilesTreeFileConnected resolveConflicts />
        )}
      </SidebarLayout>
    </div>
  );
};
