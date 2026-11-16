// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { Text, themeVars } from "@epicgames/eds-react";
import { ReloadRevisionsButtonConnected } from "@renderer/components/connected/ReloadRevisionsButtonConnected";
import { RevisionsBranchSelectorConnected } from "@renderer/components/connected/RevisionsBranchSelectorConnected";
import { RevisionsHistoryConnected } from "@renderer/components/connected/RevisionsHistoryConnected";
import { LoadingProgressBar } from "@renderer/components/LoadingProgressBar";
import { REVISIONS_CONTAINER_NAME } from "@renderer/components/RevisionHistoryItem/revisionGridColumns";
import { repositoryContentStyle } from "@renderer/layouts/RepositoryRouteLayout";
import { useAppSelector } from "@renderer/state/hooks";
import { revisionsIsLoadingMoreSelector } from "@renderer/state/selectors/revisionsIsLoadingMoreSelector";
import { spacing } from "@renderer/theme/spacing";
import { alignedItemsWithSpacingStyle } from "@renderer/theme/styles";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { CssProps } from "@renderer/theme/styles";

// Fixed-height column: the header stays put while the list scrolls.
const pageColumnStyle: CssProps = {
  flexDirection: "column",
  minHeight: 0,
};
const pageStyle = [repositoryContentStyle, pageColumnStyle];

const revisionsHeaderWrapperStyle: CssProps = {
  // Matches branches page header margin
  margin: spacing(3.75, 2, 0),
  flexGrow: 0,
};
const revisionsScrollAreaStyle: CssProps = {
  flex: 1,
  minHeight: 0,
  // Size container for the columns' @container breakpoint (panel width).
  containerType: "inline-size",
  containerName: REVISIONS_CONTAINER_NAME,
  overflowY: "auto",
  // Explicit, else overflowY:auto coerces overflowX back to auto.
  overflowX: "hidden",
  margin: spacing(0, 4),
};
const revisionsHistoryCtaWrapperStyle: CssProps = {
  position: "sticky",
  bottom: 0,
  backgroundColor: themeVars.color.background.default,
};
const revisionsHeaderFiltersStyle: CssProps = {
  display: "inline-block",
  margin: spacing(2, 0),
};
const revisionsProgressStyle = { padding: spacing(0, 2, 0, 11) };

export const RepositoryRevisionsPage = () => {
  const { t } = useTranslation();
  const [scrollElement, setScrollElement] = useState<HTMLDivElement | null>(
    null
  );
  const isLoadingMore = useAppSelector(revisionsIsLoadingMoreSelector);

  return (
    <div css={pageStyle}>
      <header css={revisionsHeaderWrapperStyle}>
        <div css={alignedItemsWithSpacingStyle}>
          <Text variant="headingMD">{t("revisions")}</Text>
          <ReloadRevisionsButtonConnected />
        </div>
        <div css={revisionsHeaderFiltersStyle}>
          <RevisionsBranchSelectorConnected />
        </div>
      </header>
      <div ref={setScrollElement} css={revisionsScrollAreaStyle}>
        <RevisionsHistoryConnected scrollElement={scrollElement} />
        <div css={revisionsHistoryCtaWrapperStyle}>
          {isLoadingMore && (
            <LoadingProgressBar
              ariaLabel="Loading more revisions"
              wrapperCss={revisionsProgressStyle}
            />
          )}
        </div>
      </div>
    </div>
  );
};
