// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LandingActionsConnected } from "@renderer/components/connected/LandingActionsConnected";
import { RepositoriesLocalActionsConnected } from "@renderer/components/connected/RepositoriesLocalActionsConnected";
import {
  RepositoriesSidebar,
  type FilterType,
} from "@renderer/components/RepositoriesSidebar";
import { CenteredContentLayout } from "@renderer/layouts/CenteredContentLayout";
import { afterPaint } from "@renderer/observability/markAfterPaint";
import { markFirstUsable } from "@renderer/observability/markFirstUsable";
import { useAppDispatch, useAppSelector } from "@renderer/state/hooks";
import { selectCurrentUserOrgName } from "@renderer/state/selectors/currentUserOrgNameSelector";
import { selectInFlightClones } from "@renderer/state/selectors/inFlightClonesSelector";
import { selectKnownPersonalNamespaces } from "@renderer/state/selectors/personalNamespacesSelector";
import { type InFlightClone } from "@renderer/state/slices/cloneSlice";
import { type SliceRepository } from "@renderer/state/slices/repositoriesSlice";
import { hashRepositoryPath } from "@renderer/utils/hashRepositoryPath";
import config from "@shared/config";
import { useCallback, useEffect, useLayoutEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useParams, useSearchParams } from "react-router-dom";
import { push } from "redux-first-history";

import {
  layoutStyle,
  pageStyle,
  useRepositoriesEmptyTitle,
  useRepositoriesFilter,
  useRepositoriesSearch,
} from "./repositoriesShared";

import type { LoreRepositoryStatusRevisionEventData } from "@lore-vcs/sdk/types/events";

// Stub to satisfy SliceRepository's statusRevision type; an empty branchName
// also keeps RepositoryRowContent from linking to the unfinished repo.
const emptyStatusRevision =
  {} as unknown as LoreRepositoryStatusRevisionEventData;

const toCloningRepo = (clone: InFlightClone): SliceRepository => ({
  id: clone.repositoryUrl,
  repositoryPath: clone.localPath,
  repositoryName: clone.repositoryName,
  statusRevision: emptyStatusRevision,
  statusFiles: [],
  ignoredPaths: [],
  outOfViewPaths: [],
  orgName: null,
  serverUrl: clone.serverUrl,
  isCloning: true,
});

export function RepositoriesLocal() {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();

  // The startup record has no fallback flag, so a hidden window still marks.
  useLayoutEffect(
    () => afterPaint(() => markFirstUsable("repositoryList")),
    []
  );

  const { orgName: orgParam } = useParams<{ orgName?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const repoIdFilter = searchParams.get("repoId");
  const filterParam = searchParams.get("filter");

  const reposList = useAppSelector((state) => state.repositories.list);
  const currentUserOrgName = useAppSelector(selectCurrentUserOrgName);
  const pluginOrganizations = useAppSelector(
    (state) => state.orgs.organizations
  );
  const personalNamespaces = useAppSelector(selectKnownPersonalNamespaces);
  const showOrgAndPersonalSections = useAppSelector(
    (state) => state.global.showOrgAndPersonalSections
  );

  const inFlightClones = useAppSelector(selectInFlightClones);

  const repos = useMemo(() => {
    const loaded = Object.values(reposList).filter(
      (r): r is SliceRepository => r !== undefined
    );
    // The clone's closing load writes the real entry under the same key just
    // before the clone settles; skip the placeholder once it lands.
    const cloning = inFlightClones
      .filter((clone) => !reposList[hashRepositoryPath(clone.localPath)])
      .map(toCloningRepo);
    return cloning.length ? [...cloning, ...loaded] : loaded;
  }, [reposList, inFlightClones]);

  const { selectedFilter, setSelectedFilter, filteredRepos } =
    useRepositoriesFilter(repos, currentUserOrgName, repoIdFilter);

  const {
    searchValue,
    searchQuery,
    handleSearchChange,
    handleSearchClear,
    searchedRepos,
  } = useRepositoriesSearch(filteredRepos);

  const emptyTitle = useRepositoriesEmptyTitle(searchQuery, selectedFilter);

  const repoFilterName = useMemo(
    () => repos.find((r) => r.id === repoIdFilter)?.repositoryName ?? null,
    [repos, repoIdFilter]
  );

  const handleClearRepoFilter = useCallback(() => {
    const next = new URLSearchParams(searchParams);
    next.delete("repoId");
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    setSelectedFilter((prev) => {
      // Org/Personal hidden: only All and Favorites are selectable, so ignore
      // orgParam and ?filter=personal (they'd land on a section that no longer
      // renders, leaving an empty view).
      if (!showOrgAndPersonalSections) {
        if (filterParam === "favorites" || prev === "favorites") {
          return "favorites";
        }
        return "all";
      }
      if (orgParam) return { orgName: orgParam };
      // ?filter= drives post-create navigation.
      if (filterParam === "personal" || filterParam === "favorites")
        return filterParam;
      if (prev === "favorites" || prev === "personal") return prev;
      return "all";
    });
  }, [orgParam, filterParam, setSelectedFilter, showOrgAndPersonalSections]);

  const handleFilterChange = useCallback(
    (filter: FilterType) => {
      setSelectedFilter(filter);
      if (typeof filter === "object") {
        dispatch(
          push(
            `${config.paths.frontend.repositoriesLocal}/${encodeURIComponent(filter.orgName)}`
          )
        );
      } else {
        dispatch(push(config.paths.frontend.repositoriesLocal));
      }
    },
    [dispatch, setSelectedFilter]
  );

  const pageTitle = useMemo(() => {
    if (selectedFilter === "all") return t("repositories.sidebar.all");
    if (selectedFilter === "favorites")
      return t("repositories.sidebar.favorites");
    if (selectedFilter === "personal")
      return currentUserOrgName ?? t("repositories.sidebar.personal");
    return selectedFilter.orgName;
  }, [selectedFilter, t, currentUserOrgName]);

  if (repos.length === 0) {
    return (
      <CenteredContentLayout rootCss={layoutStyle}>
        <LandingActionsConnected />
      </CenteredContentLayout>
    );
  }

  return (
    <div css={pageStyle}>
      <RepositoriesSidebar
        repos={repos}
        selectedFilter={selectedFilter}
        onFilterChange={handleFilterChange}
        currentUserOrgName={currentUserOrgName}
        personalNamespaces={personalNamespaces}
        pluginOrganizations={pluginOrganizations}
        showOrgAndPersonalSections={showOrgAndPersonalSections}
      />
      <RepositoriesLocalActionsConnected
        pageTitle={pageTitle}
        filteredRepos={searchedRepos}
        emptyTitle={emptyTitle}
        repoFilterName={repoFilterName}
        onClearRepoFilter={handleClearRepoFilter}
        searchValue={searchValue}
        onSearchChange={handleSearchChange}
        onSearchClear={handleSearchClear}
      />
    </div>
  );
}
