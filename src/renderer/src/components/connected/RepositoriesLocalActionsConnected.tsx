// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  ArrowsRotateRightIcon,
  Button,
  Chip,
  ProgressIndicator,
  SearchInput,
  Tag,
  Text,
  Tooltip,
} from "@epicgames/eds-react";
import { CloneRepositoryModalConnected } from "@renderer/components/connected/CloneRepositoryModalConnected";
import { CreateRepositoryFormConnected } from "@renderer/components/connected/CreateRepositoryFormConnected";
import { DeleteRepositoryDialogConnected } from "@renderer/components/connected/DeleteRepositoryDialogConnected";
import { LoadingProgressBar } from "@renderer/components/LoadingProgressBar";
import { RepositoriesTable } from "@renderer/components/RepositoriesTable";
import { CenteredContentLayout } from "@renderer/layouts/CenteredContentLayout";
import {
  layoutStyle,
  mainHeaderActionsStyle,
  mainHeaderStyle,
  mainStyle,
  searchInputStyle,
  tableContainerStyle,
} from "@renderer/pages/repositoriesShared";
import { loreLoadRepository } from "@renderer/state/actions/loreLoadRepository";
import { loreRefreshLocalRepositories } from "@renderer/state/actions/loreRefreshLocalRepositories";
import { useAppDispatch } from "@renderer/state/hooks";
import { addAlertBanner } from "@renderer/state/slices/alertBannersSlice";
import {
  getRepositoryEntryKey,
  removeStaleRepositories,
  type SliceRepository,
} from "@renderer/state/slices/repositoriesSlice";
import { spacing } from "@renderer/theme/spacing";
import {
  alignedItemsWithSpacingStyle,
  pageTitleStyle,
  type CssProps,
} from "@renderer/theme/styles";
import { isCancellation } from "@renderer/utils/awaitLoreInvoke";
import { runtimeSettings } from "@renderer/utils/runtimeSettings";
import {
  refusalMessageKey,
  runWithRepositoryAdmission,
} from "@renderer/utils/runWithRepositoryAdmission";
import config from "@shared/config";
import { getErrorMessage, isUefnUnsupportedError } from "@shared/loreErrors";
import { use, useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { generatePath } from "react-router-dom";
import { push } from "redux-first-history";

import { NewRepositoryDropdownConnected } from "./NewRepositoryDropdownConnected";

const loadingBarStyle: CssProps = {
  padding: spacing(0, 4, 0, 2),
};

const filterRowStyle: CssProps = {
  display: "flex",
  alignItems: "center",
  gap: spacing(),
  padding: spacing(2, 2, 0, 2),
};

interface Props {
  pageTitle: string;
  filteredRepos: SliceRepository[];
  emptyTitle?: string;
  repoFilterName?: string | null;
  onClearRepoFilter?: () => void;
  searchValue: string;
  onSearchChange: (value: string) => void;
  onSearchClear: () => void;
}

export function RepositoriesLocalActionsConnected({
  pageTitle,
  filteredRepos,
  emptyTitle,
  repoFilterName,
  onClearRepoFilter,
  searchValue,
  onSearchChange,
  onSearchClear,
}: Props) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const { token } = use(runtimeSettings);

  const [isCloneOpen, setIsCloneOpen] = useState(false);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isOpeningRepo, setIsOpeningRepo] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<SliceRepository | null>(
    null
  );

  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true);
    try {
      await dispatch(loreRefreshLocalRepositories()).unwrap();
    } finally {
      setIsRefreshing(false);
    }
  }, [dispatch]);

  // Auto-prune stale entries (folders deleted off-disk) on mount and on
  // window focus — the user typically deletes folders via Finder/Explorer,
  // so the focus event catches it when they switch back to the app.
  useEffect(() => {
    const refresh = () => dispatch(loreRefreshLocalRepositories());
    refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [dispatch]);

  const handleClone = useCallback(() => setIsCloneOpen(true), []);
  const handleCloseClone = useCallback(() => setIsCloneOpen(false), []);
  const handleCreateNew = useCallback(() => setIsCreateOpen(true), []);
  const handleCreateClose = useCallback(() => setIsCreateOpen(false), []);
  const handleDelete = useCallback(
    (repo: SliceRepository) => setDeleteTarget(repo),
    []
  );
  const handleDeleteClose = useCallback(() => setDeleteTarget(null), []);
  const handleOpenFolder = useCallback(
    async (repo: SliceRepository) => {
      let error: string | null = null;
      try {
        const result = await runWithRepositoryAdmission(repo, (key) =>
          window.api.openRepositoryFolder(key)
        );
        const messageKey = result.ok ? null : refusalMessageKey(result.reason);
        error = messageKey && t(messageKey);
      } catch (err) {
        error = getErrorMessage(err) || String(err);
      }
      if (!error) return;
      dispatch(
        addAlertBanner({
          id: `open-folder-failed-${getRepositoryEntryKey(repo)}`,
          status: "warning",
          message: t("repositories.showInFolder.failed", {
            name: repo.repositoryName,
            error,
          }),
        })
      );
    },
    [dispatch, t]
  );

  const handleOpenRepo = useCallback(
    async (repo: SliceRepository) => {
      setIsOpeningRepo(true);
      // Guard against entries whose local folder was deleted while the app
      // was closed — surface a clear message and drop them from the list
      // instead of silently failing inside the SDK.
      const exists = await window.api.checkRepositoryExists(
        repo.repositoryPath
      );
      if (!exists) {
        dispatch(removeStaleRepositories([getRepositoryEntryKey(repo)]));
        dispatch(
          addAlertBanner({
            id: `local-copy-missing-${repo.repositoryPath}`,
            status: "warning",
            message: t("repositories.localCopyMissing", {
              path: repo.repositoryPath,
            }),
          })
        );
        setIsOpeningRepo(false);
        return;
      }
      try {
        const loaded = await dispatch(
          loreLoadRepository({
            path: repo.repositoryPath,
            authToken: token,
            forceCheckAuth: true,
          })
        ).unwrap();
        dispatch(
          push(
            generatePath(config.paths.frontend.repositoryFilesBrowser, {
              repositoryId: loaded.id,
              hashOrBranch: loaded.statusRevision.branchName,
              "*": "",
            })
          )
        );
      } catch (error) {
        setIsOpeningRepo(false);
        // UEFN repos get their own dialog via middleware.
        const message = getErrorMessage(error);
        if (isCancellation(error) || isUefnUnsupportedError(message)) {
          return;
        }
        dispatch(
          addAlertBanner({
            id: `open-repository-failed-${repo.repositoryPath}`,
            status: "critical",
            message: message
              ? t("repositories.openFailed", {
                  name: repo.repositoryName,
                  error: message,
                })
              : t("repositories.openFailedUnknown", {
                  name: repo.repositoryName,
                }),
          })
        );
      }
    },
    [dispatch, t, token]
  );

  if (isOpeningRepo) {
    return (
      <div css={mainStyle}>
        <CenteredContentLayout rootCss={layoutStyle}>
          <ProgressIndicator label={t("repository.loading")} />
        </CenteredContentLayout>
      </div>
    );
  }

  return (
    <div css={mainStyle}>
      <div css={mainHeaderStyle}>
        <div css={alignedItemsWithSpacingStyle}>
          <Text variant="headingMD" css={pageTitleStyle}>
            {pageTitle}
          </Text>
          {!!filteredRepos.length && (
            <Tag label={String(filteredRepos.length)} />
          )}
          <Tooltip label={t("repositories.reloadButtonTooltip")}>
            <Button
              aria-label={t("repositories.reloadButtonTooltip")}
              variant="ghost"
              size="md"
              icon={<ArrowsRotateRightIcon />}
              onClick={handleRefresh}
            />
          </Tooltip>
        </div>
        <SearchInput
          variant="lowEmphasis"
          size="sm"
          label={t("repositories.search.placeholder")}
          clearLabel={t("repositories.search.clear")}
          value={searchValue}
          onChange={onSearchChange}
          onClear={onSearchClear}
          css={searchInputStyle}
        />
        <div css={mainHeaderActionsStyle}>
          <NewRepositoryDropdownConnected
            onCreateNew={handleCreateNew}
            onClone={handleClone}
          />
        </div>
      </div>
      {repoFilterName && (
        <div css={filterRowStyle}>
          <Text variant="paragraphSM">
            {t("repositories.filter.filteredBy")}
          </Text>
          <Chip
            label={repoFilterName}
            onRemove={onClearRepoFilter}
            removeLabel={`clear-repo-filter-${repoFilterName}`}
          />
        </div>
      )}
      <div css={tableContainerStyle}>
        <RepositoriesTable
          repos={filteredRepos}
          onOpen={handleOpenRepo}
          onDelete={handleDelete}
          onOpenFolder={handleOpenFolder}
          favoriteScope="local"
          emptyTitle={emptyTitle}
        />
      </div>
      {isRefreshing && (
        <LoadingProgressBar
          ariaLabel="Loading repositories"
          wrapperCss={loadingBarStyle}
        />
      )}
      <CloneRepositoryModalConnected
        isOpen={isCloneOpen}
        onClose={handleCloseClone}
      />
      {isCreateOpen ? (
        <CreateRepositoryFormConnected onClose={handleCreateClose} />
      ) : null}
      <DeleteRepositoryDialogConnected
        repo={deleteTarget}
        onClose={handleDeleteClose}
      />
    </div>
  );
}
