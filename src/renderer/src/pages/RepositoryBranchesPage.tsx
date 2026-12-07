// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { Tag, Text, themeVars } from "@epicgames/eds-react";
import { BranchesListConnected } from "@renderer/components/connected/BranchesListConnected";
import { BranchFilterChipsConnected } from "@renderer/components/connected/BranchFilterChipsConnected";
import { NewBranchButtonConnected } from "@renderer/components/connected/NewBranchButtonConnected";
import { ReloadBranchesButtonConnected } from "@renderer/components/connected/ReloadBranchesButtonConnected";
import { repositoryContentStyle } from "@renderer/layouts/RepositoryRouteLayout";
import { useAppSelector } from "@renderer/state/hooks";
import { lastLoadedRepositoryFilteredBranchesSelector } from "@renderer/state/selectors/lastLoadedRepositoryCombinedBranches";
import { lastLoadedRepositorySelectedBranchSelector } from "@renderer/state/selectors/lastLoadedRepositorySelectedBranchSelector";
import { spacing } from "@renderer/theme/spacing";
import {
  alignedItemsWithSpacingStyle,
  layoutColumnStyle,
} from "@renderer/theme/styles";
import { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Outlet } from "react-router-dom";

import type { CssProps } from "@renderer/theme/styles";

const branchesHeaderWrapperStyle: CssProps = {
  margin: spacing(3, 2, 0),
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  flexGrow: 0,
};
const FILTER_LOCATIONS = ["local", "remote", "archived"] as const;

const branchesFilterWrapperStyle: CssProps = {
  padding: spacing(2, 2, 0),
  display: "flex",
  alignItems: "center",
  gap: spacing(2),
  flexWrap: "wrap",
  // Fixed height so the status row appearing never shifts the list offset.
  minHeight: themeVars.size.dimension.px[32],
};
const branchesListWrapperStyle: CssProps = {
  flexGrow: 1,
};

export const RepositoryBranchesPage = () => {
  const { t } = useTranslation();
  const headerRef = useRef<HTMLDivElement>(null);
  const [scrollElement, setScrollElement] = useState<HTMLDivElement | null>(
    null
  );
  const currentBranch = useAppSelector(
    lastLoadedRepositorySelectedBranchSelector
  );
  const liveCount = useAppSelector(
    (state) =>
      lastLoadedRepositoryFilteredBranchesSelector(state).filter(
        (branch) => !branch.isArchived
      ).length
  );

  const contentStyle = useMemo(
    () => [repositoryContentStyle, layoutColumnStyle],
    []
  );

  return (
    <div ref={setScrollElement} css={contentStyle}>
      <div ref={headerRef}>
        <header css={branchesHeaderWrapperStyle}>
          <div css={alignedItemsWithSpacingStyle}>
            <Text variant="headingMD">{t("branches")}</Text>
            {!!liveCount && <Tag label={String(liveCount)} />}
            <ReloadBranchesButtonConnected />
          </div>
          <NewBranchButtonConnected />
        </header>
        <div css={branchesFilterWrapperStyle}>
          <BranchFilterChipsConnected locations={FILTER_LOCATIONS} />
        </div>
      </div>
      <div css={branchesListWrapperStyle}>
        <BranchesListConnected
          marginRef={headerRef}
          scrollElement={scrollElement}
          currentBranch={currentBranch}
        />
      </div>
      <Outlet />
    </div>
  );
};
