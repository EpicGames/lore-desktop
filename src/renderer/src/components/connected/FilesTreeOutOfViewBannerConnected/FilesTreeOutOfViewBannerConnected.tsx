// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// "N folders hidden" bar (ref 25652); the only way back to the switch
// dialog once rows are hidden by default, so it shows even with the
// toggle on. Matches the View Filters v2 prototype's `.vbar` layout.
//
// Visible on any directly-out-of-view node, not just a hidden folder count
// of zero — a view excluding only files
// would otherwise leave no way to reach the toggle, since the header's own
// copy of it was removed as redundant. The count message itself still only
// covers folders; it's simply omitted for a file-only exclusion.

import {
  Button,
  Checkbox,
  FunnelIcon,
  Text,
  themeVars,
} from "@epicgames/eds-react";
import { RepositoryViewModalConnected } from "@renderer/components/connected/RepositoryViewModalConnected";
import { ensureOutOfViewAncestorsLoaded } from "@renderer/state/actions/ensureOutOfViewAncestorsLoaded";
import { loreRecoverOutOfViewPathsFromViewFile } from "@renderer/state/actions/loreRecoverOutOfViewPathsFromViewFile";
import { useAppDispatch, useAppSelector } from "@renderer/state/hooks";
import { lastLoadedRepositoryHasLoadedTreeSelector } from "@renderer/state/selectors/lastLoadedRepositoryHasLoadedTreeSelector";
import { lastLoadedRepositoryHasOutOfViewSelector } from "@renderer/state/selectors/lastLoadedRepositoryHasOutOfViewSelector";
import { lastLoadedRepositoryHiddenFolderCountSelector } from "@renderer/state/selectors/lastLoadedRepositoryHiddenFolderCountSelector";
import {
  lastLoadedRepositoryOutOfViewPathsSelector,
  repositoryPathSelector,
} from "@renderer/state/selectors/lastLoadedRepositorySelector";
import { repositoryViewSelector } from "@renderer/state/selectors/repositoryViewSelector";
import { setFilesTreeFilters } from "@renderer/state/slices/filesTreeSlice";
import { setOutOfViewPaths } from "@renderer/state/slices/repositoriesSlice";
import { spacing } from "@renderer/theme/spacing";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import type { CssProps } from "@renderer/theme/styles";

const containerStyle: CssProps = {
  display: "flex",
  flexDirection: "column",
  flexShrink: 0,
  margin: spacing(0.5, 2, 1),
  border: `1px solid ${themeVars.color.border.subtle}`,
  borderRadius: spacing(1.5),
  background: themeVars.color.background.elevated.medium,
};

const messageRowStyle: CssProps = {
  display: "flex",
  flexDirection: "row",
  alignItems: "center",
  justifyContent: "space-between",
  gap: spacing(2),
  padding: spacing(1, 2),
};

const messageStyle: CssProps = {
  display: "flex",
  flexDirection: "row",
  alignItems: "center",
  gap: spacing(2),
  minWidth: 0,
};

// Boxed to the Checkbox's own sm control size (not a plain 16px square) so
// the icon above lines up with the checkbox below regardless of density.
const iconStyle: CssProps = {
  flexShrink: 0,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  width: themeVars.control.boundingBox.area.square.sm,
  color: themeVars.color.foreground.accent,
};

// Tighter than paragraphSM's default 165% — at that line height, two-line
// counts (narrow sidebar) leave an oversized gap between the lines.
const messageTextStyle: CssProps = {
  lineHeight: themeVars.size.lineHeight["130"],
};

const toggleRowStyle: CssProps = {
  display: "flex",
  alignItems: "center",
  gap: spacing(2),
  padding: spacing(1, 2),
  borderTop: `1px solid ${themeVars.color.border.subtle}`,
  cursor: "pointer",
};

// Divider reads oddly as the top edge when the message row above it is
// omitted (a file-only exclusion has no folder count to show).
const toggleRowNoMessageStyle: CssProps = {
  borderTop: "none",
};

export const FilesTreeOutOfViewBannerConnected = () => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const hasOutOfView = useAppSelector(lastLoadedRepositoryHasOutOfViewSelector);
  const hiddenFolderCount = useAppSelector(
    lastLoadedRepositoryHiddenFolderCountSelector
  );
  const filters = useAppSelector((state) => state.filesTree.filters);
  const repositoryPath = useAppSelector(repositoryPathSelector);
  const view = useAppSelector((state) =>
    repositoryViewSelector(state, repositoryPath ?? undefined)
  );
  const hasLoadedTree = useAppSelector(
    lastLoadedRepositoryHasLoadedTreeSelector
  );
  const outOfViewPaths = useAppSelector(
    lastLoadedRepositoryOutOfViewPathsSelector
  );
  const [isViewModalOpen, setIsViewModalOpen] = useState(false);

  // Keeps outOfViewPaths authoritative (ref 25827): FILTER_EXCLUDE fires
  // opportunistically, not as a query, so it can under-report (restart,
  // partial report) or over-report (stale exclusion after switching back
  // to Everything). No "already handled" memo — outOfViewPaths can reset
  // without the view changing (e.g. navigating away and back), so
  // hasOutOfView is a dependency but never a gate on the non-whole branch,
  // to catch that reset too.
  useEffect(() => {
    if (!repositoryPath || !view) return;

    if (view.kind === "whole") {
      if (hasOutOfView) {
        dispatch(setOutOfViewPaths({ repositoryPath, outOfViewPaths: [] }));
      }
      return;
    }

    if (!hasLoadedTree) return;
    void dispatch(loreRecoverOutOfViewPathsFromViewFile({ repositoryPath }));
  }, [repositoryPath, view, hasLoadedTree, hasOutOfView, dispatch]);

  // Forces the count's file-vs-folder lookup to resolve eagerly instead of
  // waiting on the user to expand the tree (see ensureOutOfViewAncestorsLoaded).
  useEffect(() => {
    if (outOfViewPaths.length === 0) return;
    void dispatch(ensureOutOfViewAncestorsLoaded({ outOfViewPaths }));
  }, [outOfViewPaths, dispatch]);

  const handleEdit = useCallback(() => setIsViewModalOpen(true), []);
  const handleClose = useCallback(() => setIsViewModalOpen(false), []);
  const handleShowOutOfViewToggle = useCallback(() => {
    dispatch(
      setFilesTreeFilters({
        ...filters,
        showOutOfView: !filters.showOutOfView,
      })
    );
  }, [dispatch, filters]);

  if (!hasOutOfView) return null;

  return (
    <>
      <div css={containerStyle}>
        {hiddenFolderCount > 0 ? (
          <div css={messageRowStyle}>
            <div css={messageStyle}>
              <FunnelIcon size={12} css={iconStyle} />
              <Text css={messageTextStyle} variant="paragraphSM">
                {t("filesTree.outOfView.hiddenFolders", {
                  count: hiddenFolderCount,
                })}
              </Text>
            </div>
            <Button size="sm" variant="solid" onClick={handleEdit}>
              {t("filesTree.outOfView.editAction")}
            </Button>
          </div>
        ) : null}
        {/* No `label`: its native <label> would double-fire with this
        row's onClick (one click, two bubbled toggles). Plain text instead. */}
        <div
          css={[
            toggleRowStyle,
            hiddenFolderCount === 0 && toggleRowNoMessageStyle,
          ]}
          onClick={handleShowOutOfViewToggle}
          data-testid="out-of-view-toggle-row"
        >
          <Checkbox
            size="sm"
            aria-label={t("filesTree.filters.show-out-of-view")}
            checked={filters.showOutOfView}
          />
          <Text variant="paragraphSM">
            {t("filesTree.filters.show-out-of-view")}
          </Text>
        </div>
      </div>
      <RepositoryViewModalConnected
        isOpen={isViewModalOpen}
        onClose={handleClose}
      />
    </>
  );
};
