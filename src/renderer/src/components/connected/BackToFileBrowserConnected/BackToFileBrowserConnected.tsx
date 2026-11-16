// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { ChevronLeftIcon } from "@epicgames/eds-react";
import { useAppDispatch, useAppSelector } from "@renderer/state/hooks";
import { lastLoadedRepositoryHasConflictsSelector } from "@renderer/state/selectors/lastLoadedRepositoryHasConflictsSelector";
import {
  lastLoadedRepositoryBranchNameSelector,
  lastLoadedRepositoryIdSelector,
} from "@renderer/state/selectors/lastLoadedRepositorySelector";
import {
  buildConflictsUrl,
  buildFileBrowserUrl,
} from "@renderer/utils/urlHelpers";
import { memo, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { push } from "redux-first-history";

import type { CssProps } from "@renderer/theme/styles";

const backToFileBrowserButtonStyle: CssProps = {
  display: "flex",
  alignItems: "center",
  justifyContent: "flex-start",
  cursor: "pointer",
};

export interface IBackToFileBrowserConnectedProps {
  checkForConflicts?: boolean;
}

export const BackToFileBrowserConnected = memo(
  ({ checkForConflicts = false }: IBackToFileBrowserConnectedProps) => {
    const dispatch = useAppDispatch();
    const { t } = useTranslation();
    const repositoryId = useAppSelector(lastLoadedRepositoryIdSelector);
    const branchName = useAppSelector(lastLoadedRepositoryBranchNameSelector);
    const hasConflicts = useAppSelector(
      lastLoadedRepositoryHasConflictsSelector
    );

    const onButtonClick = useCallback(() => {
      if (!repositoryId) return;

      if (checkForConflicts && hasConflicts) {
        dispatch(push(buildConflictsUrl(repositoryId)));
      } else if (branchName) {
        dispatch(push(buildFileBrowserUrl(repositoryId, branchName)));
      }
    }, [dispatch, repositoryId, branchName, checkForConflicts, hasConflicts]);

    return (
      <div css={backToFileBrowserButtonStyle} onClick={onButtonClick}>
        <ChevronLeftIcon />
        {t("submit.back.file-browser")}
      </div>
    );
  }
);
