// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { Text, themeVars } from "@epicgames/eds-react";
import { BranchListItem } from "@renderer/components/BranchListItem";
import { BRANCH_GRID_COLUMNS } from "@renderer/components/BranchListItem/branchGridColumns";
import { loreBranchSwitch } from "@renderer/state/actions/loreBranchSwitch";
import { useAppDispatch, useAppSelector } from "@renderer/state/hooks";
import {
  dispatchBranchListRefresh,
  branchListRefreshRule,
} from "@renderer/state/middlewares/branchListRefreshRules";
import { lastLoadedRepositoryCombinedBranchesSelector } from "@renderer/state/selectors/lastLoadedRepositoryCombinedBranches";
import { lastLoadedRepositoryCurrentBranchHasStagedFilesSelector } from "@renderer/state/selectors/lastLoadedRepositoryCurrentBranchHasStagedFilesSelector";
import { lastLoadedRepositoryHasConflictsSelector } from "@renderer/state/selectors/lastLoadedRepositoryHasConflictsSelector";
import {
  lastLoadedRepositoryDefaultBranchIdSelector,
  lastLoadedRepositoryDefaultBranchNameSelector,
  lastLoadedRepositoryIdSelector,
  lastLoadedRepositoryIsLocalOnlySelector,
  lastLoadedRepositoryLocalIdentitySelector,
  lastLoadedRepositoryRepositoryPathSelector,
} from "@renderer/state/selectors/lastLoadedRepositorySelector";
import { spacing } from "@renderer/theme/spacing";
import { isDefaultBranch } from "@renderer/utils/sortBranchList";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Virtualizer } from "virtua";

import type { LoreBranchListEntryEventData } from "@lore-vcs/sdk/types/events";
import type { CssProps } from "@renderer/theme/styles";
import type { RefObject } from "react";

const BRANCHES_LIST_ROW_SIZE = 32;

const branchesListWrapperStyle: CssProps = {
  display: "flex",
  position: "relative",
  flexDirection: "column",
  margin: spacing(2, 2),
};
const branchContentWrapperStyle: CssProps = {
  height: "100%",
  background: themeVars.color.background.fill.faint,
  borderRadius: spacing(3),
};
const branchesListGridStyle: CssProps = {
  position: "relative",
  display: "grid",
  width: "100%",
  gridAutoRows: `minmax(${BRANCHES_LIST_ROW_SIZE}px, auto)`,
  gridAutoFlow: "row",
  gridTemplateColumns: "1fr",
  whiteSpace: "pre-wrap",
  overflowWrap: "anywhere",
  alignItems: "center",
  overflow: "hidden",
};
const branchHeaderCellStyle: CssProps = {
  padding: spacing(1, 2),
};

const branchHeaderRowStyle: CssProps = {
  display: "grid",
  gridTemplateColumns: BRANCH_GRID_COLUMNS,
  gridAutoRows: `${BRANCHES_LIST_ROW_SIZE}px`,
  alignItems: "center",
  position: "relative",
  width: "100%",
};

export interface IBranchesListProps {
  scrollElement?: HTMLDivElement | null;
  marginRef?: RefObject<HTMLDivElement | null>;
  currentBranch: LoreBranchListEntryEventData | null;
}

export const BranchesListConnected = ({
  scrollElement,
  marginRef,
  currentBranch,
}: IBranchesListProps) => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const repositoryId = useAppSelector(lastLoadedRepositoryIdSelector);
  const repositoryPath = useAppSelector(
    lastLoadedRepositoryRepositoryPathSelector
  );
  const isLocalOnly = useAppSelector(lastLoadedRepositoryIsLocalOnlySelector);
  const localIdentity = useAppSelector(
    lastLoadedRepositoryLocalIdentitySelector
  );
  const allBranches = useAppSelector(
    lastLoadedRepositoryCombinedBranchesSelector
  );
  const archiving = useAppSelector((state) =>
    repositoryId ? state.branches.archivingBranches?.[repositoryId] : undefined
  );
  // An archived branch stays in the slice until the follow-up refetch prunes
  // it; hide it now rather than leave an actionable row for that long.
  const branches = useMemo(
    () =>
      archiving
        ? allBranches.filter(
            (branch) => archiving[branch.name]?.status !== "archived"
          )
        : allBranches,
    [allBranches, archiving]
  );
  const defaultBranchId = useAppSelector(
    lastLoadedRepositoryDefaultBranchIdSelector
  );
  const defaultBranchName = useAppSelector(
    lastLoadedRepositoryDefaultBranchNameSelector
  );

  const scrollRef = useRef<HTMLDivElement>(null);
  scrollRef.current = scrollElement ?? null;

  const margin = marginRef?.current?.getBoundingClientRect().height ?? 0;

  useEffect(() => {
    if (!repositoryId || !repositoryPath) return;

    dispatchBranchListRefresh(
      dispatch,
      { id: repositoryId, repositoryPath },
      branchListRefreshRule("view"),
      { showProgress: true }
    );
  }, [dispatch, repositoryId, repositoryPath]);

  const currentBranchHasStagedFiles = useAppSelector(
    lastLoadedRepositoryCurrentBranchHasStagedFilesSelector
  );
  const hasConflicts = useAppSelector(lastLoadedRepositoryHasConflictsSelector);
  const isSwitchingBranch = useAppSelector(
    (state) => state.branches.isSwitchingBranch
  );

  const handleBranchDoubleClick = useCallback(
    async (branchName: string, isCurrent: boolean) => {
      if (
        isCurrent ||
        !repositoryId ||
        !repositoryPath ||
        isSwitchingBranch ||
        hasConflicts
      ) {
        return;
      }

      try {
        await dispatch(
          loreBranchSwitch({
            repositoryId,
            repositoryPath,
            branch: branchName,
            showProgress: true,
          })
        ).unwrap();
      } catch (error) {
        console.error((error as Error).message ?? String(error));
      }
    },
    [dispatch, hasConflicts, isSwitchingBranch, repositoryId, repositoryPath]
  );

  return (
    <div css={branchesListWrapperStyle}>
      <div css={branchHeaderRowStyle}>
        <Text variant="listMD" color="secondary" css={branchHeaderCellStyle}>
          {t("branches.header.branch")}
        </Text>
        <Text variant="listMD" color="secondary" css={branchHeaderCellStyle}>
          {t("branches.header.user")}
        </Text>
        <Text variant="listMD" color="secondary" css={branchHeaderCellStyle}>
          {t("branches.header.type")}
        </Text>
      </div>
      <div css={branchesListGridStyle}>
        <div css={branchContentWrapperStyle}>
          <Virtualizer
            scrollRef={scrollRef}
            startMargin={margin}
            itemSize={BRANCHES_LIST_ROW_SIZE}
          >
            {branches.map((branch, index) => {
              const isFirst = index === 0;
              const isLast = index === branches.length - 1;
              const isSelected = branch.id === currentBranch?.id;
              const hasStagedFiles =
                isSelected && !!currentBranchHasStagedFiles;
              const isDefault = isDefaultBranch(
                branch,
                defaultBranchId,
                defaultBranchName
              );

              return (
                <BranchListItem
                  key={`branch-${branch.id}`}
                  isFirst={isFirst}
                  isLast={isLast}
                  isCurrent={isSelected}
                  isDefault={isDefault}
                  branch={branch}
                  hasStagedFiles={hasStagedFiles}
                  isSwitchingBranch={isSwitchingBranch}
                  isArchiving={!!archiving?.[branch.name]}
                  isLocalOnly={isLocalOnly}
                  localIdentity={localIdentity}
                  onItemDoubleClick={handleBranchDoubleClick}
                />
              );
            })}
          </Virtualizer>
        </div>
      </div>
    </div>
  );
};
