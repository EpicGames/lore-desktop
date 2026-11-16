// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  EDSProvider,
  EllipsisHorizontalIcon,
  highDensityThemeClass,
  IconButton,
  Menu,
  MenuItem,
  MenuSection,
} from "@epicgames/eds-react";
import { useAppDispatch, useAppSelector } from "@renderer/state/hooks";
import { fileTreeSelectedPathSelector } from "@renderer/state/selectors/fileTreeSelectedPathSelector";
import { lastLoadedRepositoryConflictFilesSelector } from "@renderer/state/selectors/lastLoadedRepositoryConflictFilesSelector";
import { lastLoadedRepositoryIdSelector } from "@renderer/state/selectors/lastLoadedRepositorySelector";
import { setConflictResolution } from "@renderer/state/slices/submitFlowSlice";
import { ConflictResolutionSide } from "@shared/conflicts";
import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";

import type { CssProps } from "@renderer/theme/styles";

const menuStyle: CssProps = {
  minWidth: "240px",
};

export interface IConflictsHeaderContextMenuConnectedProps {
  selectedFilePaths: ReadonlySet<string>;
}

export const ConflictsHeaderContextMenuConnected = ({
  selectedFilePaths,
}: IConflictsHeaderContextMenuConnectedProps) => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const repositoryId = useAppSelector(lastLoadedRepositoryIdSelector);
  const conflictFiles = useAppSelector(
    lastLoadedRepositoryConflictFilesSelector
  );
  const conflictResolutions = useAppSelector((state) =>
    repositoryId
      ? state.submitFlow.conflictResolutions[repositoryId]
      : undefined
  );
  const currentFilePath = useAppSelector(fileTreeSelectedPathSelector);

  const effectiveSelectedPaths = useMemo(
    () =>
      selectedFilePaths.size > 0
        ? selectedFilePaths
        : currentFilePath
          ? new Set([currentFilePath])
          : new Set<string>(),
    [selectedFilePaths, currentFilePath]
  );

  const selectedCount = effectiveSelectedPaths.size;

  const hasResolvedSelected = useMemo(
    () =>
      conflictFiles.some(
        (file) =>
          effectiveSelectedPaths.has(`/${file.path}`) &&
          conflictResolutions?.[file.path] !== undefined &&
          conflictResolutions[file.path] !==
            ConflictResolutionSide.INDETERMINATE
      ),
    [conflictFiles, conflictResolutions, effectiveSelectedPaths]
  );

  const hasAnyResolved = useMemo(
    () =>
      conflictFiles.some(
        (file) =>
          conflictResolutions?.[file.path] !== undefined &&
          conflictResolutions[file.path] !==
            ConflictResolutionSide.INDETERMINATE
      ),
    [conflictFiles, conflictResolutions]
  );

  const handleMenuAction = useCallback(
    (key: string | number) => {
      if (!repositoryId) return;

      if (
        key === "resolve-selected-current" ||
        key === "resolve-selected-incoming"
      ) {
        const resolution =
          key === "resolve-selected-current"
            ? ConflictResolutionSide.OURS
            : ConflictResolutionSide.THEIRS;
        for (const file of conflictFiles) {
          if (effectiveSelectedPaths.has(`/${file.path}`)) {
            dispatch(
              setConflictResolution({
                repositoryId,
                filePath: file.path,
                resolution,
              })
            );
          }
        }
        return;
      }

      if (key === "resolve-current" || key === "resolve-incoming") {
        const resolution =
          key === "resolve-current"
            ? ConflictResolutionSide.OURS
            : ConflictResolutionSide.THEIRS;
        for (const file of conflictFiles) {
          dispatch(
            setConflictResolution({
              repositoryId,
              filePath: file.path,
              resolution,
            })
          );
        }
        return;
      }

      if (key === "unresolve-selected") {
        for (const file of conflictFiles) {
          if (effectiveSelectedPaths.has(`/${file.path}`)) {
            dispatch(
              setConflictResolution({
                repositoryId,
                filePath: file.path,
                resolution: ConflictResolutionSide.INDETERMINATE,
              })
            );
          }
        }
        return;
      }

      if (key === "unresolve-all") {
        for (const file of conflictFiles) {
          dispatch(
            setConflictResolution({
              repositoryId,
              filePath: file.path,
              resolution: ConflictResolutionSide.INDETERMINATE,
            })
          );
        }
      }
    },
    [conflictFiles, dispatch, repositoryId, effectiveSelectedPaths]
  );

  return (
    <EDSProvider themeClass={highDensityThemeClass}>
      <Menu
        css={menuStyle}
        trigger={
          <IconButton
            icon={<EllipsisHorizontalIcon />}
            variant="ghost"
            aria-label="conflicts-menu-trigger"
          />
        }
        onAction={handleMenuAction}
      >
        <MenuSection>
          <MenuItem
            id="resolve-selected-current"
            disabled={selectedCount === 0}
          >
            {t("conflicts.resolve.selectedWithCurrent", {
              count: selectedCount,
            })}
          </MenuItem>
          <MenuItem
            id="resolve-selected-incoming"
            disabled={selectedCount === 0}
          >
            {t("conflicts.resolve.selectedWithIncoming", {
              count: selectedCount,
            })}
          </MenuItem>
          <MenuItem id="resolve-current">
            {t("conflicts.resolve.allWithCurrent")}
          </MenuItem>
          <MenuItem id="resolve-incoming">
            {t("conflicts.resolve.allWithIncoming")}
          </MenuItem>
          <MenuItem id="unresolve-selected" disabled={!hasResolvedSelected}>
            {t("conflicts.unresolve.selected")}
          </MenuItem>
          <MenuItem id="unresolve-all" disabled={!hasAnyResolved}>
            {t("conflicts.unresolve.all")}
          </MenuItem>
        </MenuSection>
      </Menu>
    </EDSProvider>
  );
};
