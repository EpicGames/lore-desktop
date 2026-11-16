// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  ArrowTurnUpLeftIcon,
  EDSProvider,
  EllipsisHorizontalIcon,
  FileMinusIcon,
  highDensityThemeClass,
  IconButton,
  Menu,
  MenuItem,
  MenuSection,
  Text,
} from "@epicgames/eds-react";
import {
  confirmationDialog,
  ConfirmationDialogResponse,
} from "@renderer/state/actions/confirmationDialog";
import { loreFileReset } from "@renderer/state/actions/loreFileReset";
import { loreFileUnstage } from "@renderer/state/actions/loreFileUnstage";
import { useAppDispatch, useAppSelector } from "@renderer/state/hooks";
import {
  lastLoadedRepositoryBranchNameSelector,
  lastLoadedRepositoryIdSelector,
  lastLoadedRepositoryRepositoryPathSelector,
  lastLoadedRepositoryStatusFilesSelector,
} from "@renderer/state/selectors/lastLoadedRepositorySelector";
import { spacing } from "@renderer/theme/spacing";
import { criticalDialogTextStyle } from "@renderer/theme/styles";
import { STABLE_EMPTY_OBJECT } from "@renderer/utils/stableReferences";
import { buildFileBrowserUrl } from "@renderer/utils/urlHelpers";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { push } from "redux-first-history";

import type { CssProps } from "@renderer/theme/styles";

const menuStyle: CssProps = {
  minWidth: "240px",
};

const iconStyle: CssProps = {
  width: "12px !important",
  height: "12px !important",
  margin: spacing(0, 0.75),
};

const menuItemStyle: CssProps = {
  "& > div": {
    display: "flex",
    alignItems: "center",
  },
};

export const SubmitFlowHeaderMenuConnected = () => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const repositoryId = useAppSelector(lastLoadedRepositoryIdSelector);
  const repositoryPath = useAppSelector(
    lastLoadedRepositoryRepositoryPathSelector
  );
  const statusFiles = useAppSelector(lastLoadedRepositoryStatusFilesSelector);
  const branchName = useAppSelector(lastLoadedRepositoryBranchNameSelector);
  const optimisticStaging = useAppSelector(
    (state) =>
      state.submitFlow.optimisticStaging[repositoryId ?? ""] ??
      STABLE_EMPTY_OBJECT
  );
  // An unstage mid-commit never reaches the commit, which commits whatever the
  // SDK already has staged, so it is locked until the commit settles.
  const isCommitting = useAppSelector((state) => state.revisions.isCommitting);

  const { allFiles, stagedFiles } = useMemo(() => {
    const trackedFiles =
      statusFiles?.filter((file) => !file.flagConflict) ?? [];
    const basePath = repositoryPath ?? "";

    const allFilesArray: string[] = [];
    const stagedFilesArray: string[] = [];

    for (const file of trackedFiles) {
      // Convert relative path to full path by prepending repository path
      const fullPath = `${basePath}/${file.path}`;
      allFilesArray.push(fullPath);

      const optimisticValue = optimisticStaging[file.path];
      const isStaged =
        optimisticValue !== undefined ? optimisticValue : file.flagStaged;

      if (isStaged) {
        stagedFilesArray.push(fullPath);
      }
    }

    return {
      allFiles: allFilesArray,
      stagedFiles: stagedFilesArray,
    };
  }, [statusFiles, repositoryPath, optimisticStaging]);

  const previousAllFilesLength = useRef<number>(allFiles.length);

  useEffect(() => {
    // Navigate to file browser only when all files are reverted (count transitions from >0 to 0)
    // Don't navigate on unstage all, only on revert all
    if (
      repositoryId &&
      branchName &&
      previousAllFilesLength.current > 0 &&
      allFiles.length === 0
    ) {
      dispatch(push(buildFileBrowserUrl(repositoryId, branchName, "")));
    }
    previousAllFilesLength.current = allFiles.length;
  }, [allFiles.length, dispatch, repositoryId, branchName]);

  const handleMenuAction = useCallback(
    async (key: string | number) => {
      if (!repositoryId || !repositoryPath) {
        return;
      }

      if (key === "unstage-all") {
        if (stagedFiles.length === 0) return;

        try {
          await dispatch(
            loreFileUnstage({
              paths: stagedFiles,
              repositoryPath,
              repositoryId,
              showProgress: true,
            })
          ).unwrap();
        } catch (error) {
          console.error((error as Error).message ?? String(error));
        }
      } else if (key === "revert-all") {
        if (allFiles.length === 0) return;

        const dialogResult = await dispatch(
          confirmationDialog({
            title: t("filesTree.dialog.reset.title"),
            content: (
              <div>
                <Text variant="paragraphMD">
                  {t("filesTree.dialog.reset.primaryText")}
                </Text>
                <Text variant="paragraphMD" css={criticalDialogTextStyle}>
                  {t("filesTree.dialog.reset.criticalText")}
                </Text>
              </div>
            ),
            confirmButtonText: t("revert.changes"),
            confirmButtonVariant: "critical",
          })
        ).unwrap();

        if (dialogResult.response === ConfirmationDialogResponse.CONFIRM) {
          try {
            await dispatch(
              loreFileReset({
                paths: allFiles,
                repositoryPath,
                repositoryId,
                showProgress: true,
              })
            ).unwrap();
          } catch (error) {
            console.error((error as Error).message ?? String(error));
          }
        }
      }
    },
    [dispatch, repositoryId, repositoryPath, allFiles, stagedFiles, t]
  );

  return (
    <EDSProvider themeClass={highDensityThemeClass}>
      <Menu
        size="sm"
        css={menuStyle}
        trigger={
          <IconButton
            icon={<EllipsisHorizontalIcon />}
            variant="ghost"
            aria-label="submit-flow-menu-trigger"
          />
        }
        onAction={handleMenuAction}
      >
        <MenuSection>
          <MenuItem
            id="revert-all"
            disabled={!allFiles.length}
            icon={<ArrowTurnUpLeftIcon css={iconStyle} />}
            css={menuItemStyle}
          >
            {t("submit.revert.all")}
          </MenuItem>
          <MenuItem
            id="unstage-all"
            disabled={!stagedFiles.length || isCommitting}
            icon={<FileMinusIcon css={iconStyle} />}
            css={menuItemStyle}
          >
            {t("submit.unstage.all")}
          </MenuItem>
        </MenuSection>
      </Menu>
    </EDSProvider>
  );
};
