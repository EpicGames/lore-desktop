// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { Tag, Text } from "@epicgames/eds-react";
import { BranchesListConnected } from "@renderer/components/connected/BranchesListConnected";
import { NewBranchButtonConnected } from "@renderer/components/connected/NewBranchButtonConnected";
import { ReloadBranchesButtonConnected } from "@renderer/components/connected/ReloadBranchesButtonConnected";
import { LoadingProgressBar } from "@renderer/components/LoadingProgressBar";
import { repositoryContentStyle } from "@renderer/layouts/RepositoryRouteLayout";
import { useAppSelector } from "@renderer/state/hooks";
import { branchesIsListingSelector } from "@renderer/state/selectors/branchesIsListingSelector";
import { lastLoadedRepositoryCombinedBranchesSelector } from "@renderer/state/selectors/lastLoadedRepositoryCombinedBranches";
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
const branchesListWrapperStyle: CssProps = {
  flexGrow: 1,
};
const branchesLoadingCtaWrapperStyle: CssProps = {
  position: "sticky",
  bottom: 0,
};
const branchesProgressStyle = { padding: spacing(0, 2) };

export const RepositoryBranchesPage = () => {
  const { t } = useTranslation();
  const headerRef = useRef<HTMLDivElement>(null);
  const [scrollElement, setScrollElement] = useState<HTMLDivElement | null>(
    null
  );
  const currentBranch = useAppSelector(
    lastLoadedRepositorySelectedBranchSelector
  );
  const isListing = useAppSelector(branchesIsListingSelector);
  const branches = useAppSelector(lastLoadedRepositoryCombinedBranchesSelector);

  const contentStyle = useMemo(
    () => [repositoryContentStyle, layoutColumnStyle],
    []
  );

  return (
    <div ref={setScrollElement} css={contentStyle}>
      <header ref={headerRef} css={branchesHeaderWrapperStyle}>
        <div css={alignedItemsWithSpacingStyle}>
          <Text variant="headingMD">{t("branches")}</Text>
          {!!branches.length && <Tag label={String(branches.length)} />}
          <ReloadBranchesButtonConnected />
        </div>
        <NewBranchButtonConnected />
      </header>
      <div css={branchesListWrapperStyle}>
        <BranchesListConnected
          marginRef={headerRef}
          scrollElement={scrollElement}
          currentBranch={currentBranch}
        />
      </div>
      <div css={branchesLoadingCtaWrapperStyle}>
        {isListing && (
          <LoadingProgressBar
            ariaLabel="Loading branches"
            wrapperCss={branchesProgressStyle}
          />
        )}
      </div>
      <Outlet />
    </div>
  );
};
