// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { css } from "@emotion/react";
import { Text } from "@epicgames/eds-react";
import { memo } from "react";
import { useTranslation } from "react-i18next";

import i18nInstance from "../config/i18n";
import { useAppSelector } from "../state/hooks";
import { selectHasNoRevisions } from "../state/selectors/selectHasNoRevisions";
import { selectLanguageReceived } from "../state/selectors/selectLanguage";
import { spacing } from "../theme/spacing";

// Below LoadingOverlay (100) and the progress pill (20); pointer-transparent to keep pan/zoom.
const wrapperStyles = css({
  position: "absolute",
  inset: 0,
  zIndex: 10,
  pointerEvents: "none",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  padding: spacing(4),
  textAlign: "center",
  color: "#e0e0e0",
});

export const NoRevisionsMessage = memo(function NoRevisionsMessage() {
  const { t } = useTranslation(undefined, { i18n: i18nInstance });
  const languageReceived = useAppSelector(selectLanguageReceived);
  const hasNoRevisions = useAppSelector(selectHasNoRevisions);

  if (!hasNoRevisions || !languageReceived) return null;

  return (
    <div css={wrapperStyles} data-testid="no-revisions-message">
      <Text variant="uiMD">{t("graph.noRevisions")}</Text>
    </div>
  );
});
