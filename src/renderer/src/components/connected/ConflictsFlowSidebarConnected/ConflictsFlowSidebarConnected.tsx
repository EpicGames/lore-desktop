// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  Divider,
  LoadingIcon,
  Skeleton,
  Tag,
  Text,
} from "@epicgames/eds-react";
import { BackToFileBrowserConnected } from "@renderer/components/connected/BackToFileBrowserConnected";
import { FilesTreeSkeleton } from "@renderer/components/FilesTreeSkeleton";
import { filesTreeListStagedDirectories } from "@renderer/state/actions/filesTreeListStagedDirectories";
import { useAppDispatch, useAppSelector } from "@renderer/state/hooks";
import { lastLoadedRepositoryConflictsCountSelector } from "@renderer/state/selectors/lastLoadedRepositoryConflictsCountSelector";
import { lastLoadedRepositoryConflictsFileTreeSelector } from "@renderer/state/selectors/lastLoadedRepositoryConflictsFileTreeSelector";
import {
  lastLoadedRepositoryIdSelector,
  lastLoadedRepositoryStatusFilesSelector,
} from "@renderer/state/selectors/lastLoadedRepositorySelector";
import { spacing } from "@renderer/theme/spacing";
import { centeredBoxStyle, type CssProps } from "@renderer/theme/styles";
import { buildSubmitFlowUrl } from "@renderer/utils/urlHelpers";
import { memo, useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { AUTO_EXPAND_MAX_FILES } from "../../FilesTree/constants";
import { ConflictsFlowButtonConnected } from "../ConflictsFlowButtonConnected";
import { ConflictsFlowFilesTreeConnected } from "../ConflictsFlowFilesTreeConnected";
import { ConflictsFlowStatusConnected } from "../ConflictsFlowStatusConnected";
import { ConflictsHeaderContextMenuConnected } from "../ConflictsHeaderContextMenuConnected";

const filesTreeWrapperStyle: CssProps = {
  display: "flex",
  flexDirection: "column",
  height: "100%",
  minHeight: 0,
  overflow: "hidden",
  padding: spacing(0, 1),
};

const conflictsHeaderStyle: CssProps = {
  padding: spacing(),
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
};

const conflictsHeaderLeftSideStyle: CssProps = {
  display: "flex",
  alignItems: "center",
  gap: spacing(),
};

const filesTreeStyle: CssProps = {
  display: "flex",
  flexDirection: "column",
  overflowY: "auto",
  overflowX: "hidden",
  minHeight: 0,
  alignItems: "flex-start",
  flexGrow: 1,
};

const filesTreeCtasWrapperStyle: CssProps = {
  boxSizing: "border-box",
};

const filesTreeHeaderStyle: CssProps = {
  display: "flex",
  alignItems: "center",
  padding: spacing(2, 1),
  gap: spacing(),
};

const statusSkeletonWrapperStyle: CssProps = {
  display: "flex",
  flexDirection: "column",
  gap: spacing(2),
  padding: spacing(1.25, 2, 3),
  "& > div:nth-of-type(2)": {
    width: "60%",
  },
};

const dividerStyle: CssProps = {
  margin: spacing(1, 0),
};

export const ConflictsFlowSidebarConnected = memo(() => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const repositoryId = useAppSelector(lastLoadedRepositoryIdSelector);
  const statusFiles = useAppSelector(lastLoadedRepositoryStatusFilesSelector);
  const [selectedFilePaths, setSelectedFilePaths] = useState<Set<string>>(
    () => new Set()
  );
  const handleSelectionChange = useCallback((paths: Set<string>) => {
    setSelectedFilePaths(paths);
  }, []);

  const unresolvedConflictsCount = useAppSelector(
    lastLoadedRepositoryConflictsCountSelector
  );

  const filesTree = useAppSelector(
    lastLoadedRepositoryConflictsFileTreeSelector
  );

  const isTreeLoading = useAppSelector(
    (state) => state.filesTree.isLoadingStagedFolders
  );
  const isMergingBranch = useAppSelector(
    (state) => state.branches.isMergingBranch
  );
  const expectedConflictsCount = useAppSelector(
    (state) => state.branches.expectedConflictsCount
  );

  const isOverExpandLimit =
    unresolvedConflictsCount.total > AUTO_EXPAND_MAX_FILES;
  const [listedOverLimitFor, setListedOverLimitFor] = useState<string | null>(
    null
  );

  // Above the limit the tree opens collapsed, but until the folders are listed
  // every conflict sits at the root as a file row, so there is nothing to
  // collapse and the first render mounts them all. Wait for the listing.
  const isAwaitingFolderListing =
    isOverExpandLimit && listedOverLimitFor !== repositoryId;

  const hasTreeData = filesTree.length > 0;
  const shouldShowSkeleton =
    isAwaitingFolderListing ||
    ((isTreeLoading ||
      (isMergingBranch && (expectedConflictsCount ?? 0) > 0)) &&
      !hasTreeData);

  // isOverExpandLimit is a dependency so crossing the limit always starts a
  // listing that can release the skeleton.
  useEffect(() => {
    if (!repositoryId) return;
    void dispatch(filesTreeListStagedDirectories()).then(() => {
      // A listing that began under the limit can finish before the conflicts
      // it never listed arrive, so it must not release the skeleton.
      if (isOverExpandLimit) setListedOverLimitFor(repositoryId);
    });
  }, [dispatch, repositoryId, statusFiles?.length, isOverExpandLimit]);

  let to: string | undefined = undefined;
  if (repositoryId) {
    to = buildSubmitFlowUrl(repositoryId);
  }

  return (
    <>
      <div css={filesTreeHeaderStyle}>
        <BackToFileBrowserConnected />
      </div>
      <div css={filesTreeWrapperStyle}>
        <div css={conflictsHeaderStyle}>
          <div css={conflictsHeaderLeftSideStyle}>
            <Text variant="headingSM">{t("conflicts.filesTree.header")}</Text>
            <Tag
              label={
                <div css={centeredBoxStyle}>
                  {shouldShowSkeleton ? (
                    <LoadingIcon size={12} />
                  ) : (
                    unresolvedConflictsCount.unresolved
                  )}
                </div>
              }
              size="sm"
            />
          </div>
          <ConflictsHeaderContextMenuConnected
            selectedFilePaths={selectedFilePaths}
          />
        </div>
        <div css={filesTreeStyle}>
          {shouldShowSkeleton ? (
            <FilesTreeSkeleton />
          ) : (
            <ConflictsFlowFilesTreeConnected
              selectedFilePaths={selectedFilePaths}
              onSelectionChange={handleSelectionChange}
            />
          )}
        </div>
        <div css={filesTreeCtasWrapperStyle}>
          <Divider css={dividerStyle} />
          <ConflictsFlowButtonConnected
            to={to}
            disabled={!!unresolvedConflictsCount.unresolved}
          />
          {shouldShowSkeleton ? (
            <div css={statusSkeletonWrapperStyle}>
              <Skeleton size={8} />
              <Skeleton size={8} />
            </div>
          ) : (
            <ConflictsFlowStatusConnected />
          )}
        </div>
      </div>
    </>
  );
});
