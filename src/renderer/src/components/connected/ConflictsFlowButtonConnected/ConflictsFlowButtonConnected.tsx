// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { Button } from "@epicgames/eds-react";
import { useAppDispatch, useAppSelector } from "@renderer/state/hooks";
import { hasModifiedFilesSelector } from "@renderer/state/selectors/lastLoadedRepositoryChangesFileTreeSelector";
import { lastLoadedRepositoryIdSelector } from "@renderer/state/selectors/lastLoadedRepositorySelector";
import { spacing } from "@renderer/theme/spacing";
import { buildConflictsUrl } from "@renderer/utils/urlHelpers";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { push } from "redux-first-history";

import { CancelFlowButtonConnected } from "../CancelFlowButtonConnected";

import type { CssProps } from "@renderer/theme/styles";

const conflictsFlowButtonWrapperStyle: CssProps = {
  padding: spacing(2),
};

const buttonsColumnStyle: CssProps = {
  display: "flex",
  flexDirection: "column",
  gap: spacing(),
};

interface IConflictsFlowButtonConnectedProps {
  to?: string;
  disabled?: boolean;
}

export const ConflictsFlowButtonConnected = ({
  to,
  disabled = false,
}: IConflictsFlowButtonConnectedProps) => {
  const dispatch = useAppDispatch();
  const { t } = useTranslation();
  const hasModifiedFiles = useAppSelector(hasModifiedFilesSelector);
  const repositoryId = useAppSelector(lastLoadedRepositoryIdSelector);

  let urlAction = to;
  if (!to && repositoryId) {
    urlAction = buildConflictsUrl(repositoryId);
  }

  const onConflictsButtonClick = useCallback(() => {
    if (urlAction) {
      dispatch(push(urlAction));
    }
  }, [dispatch, urlAction]);

  if (!hasModifiedFiles) {
    return null;
  }

  return (
    <div css={conflictsFlowButtonWrapperStyle}>
      <div css={buttonsColumnStyle}>
        <Button fullWidth onClick={onConflictsButtonClick} disabled={disabled}>
          {t("conflicts.resolve")}
        </Button>
        <CancelFlowButtonConnected />
      </div>
    </div>
  );
};
