// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { Text, themeVars } from "@epicgames/eds-react";
import { useAppSelector } from "@renderer/state/hooks";
import { lastLoadedRepositoryStagingCountSelector } from "@renderer/state/selectors/lastLoadedRepositoryStagingCountSelector";
import { spacing } from "@renderer/theme/spacing";
import { memo } from "react";
import { useTranslation } from "react-i18next";

import type { CssProps } from "@renderer/theme/styles";

const statusWrapperStyle: CssProps = {
  marginTop: spacing(2),
};

const statusTextStyle: CssProps = {
  color: themeVars.color.foreground.secondary,
};

export const SubmitFlowStatusConnected = memo(() => {
  const { t } = useTranslation();
  const { staged, total } = useAppSelector(
    lastLoadedRepositoryStagingCountSelector
  );

  if (!total) {
    return null;
  }

  return (
    <div css={statusWrapperStyle}>
      <Text variant="paragraphXS" css={statusTextStyle}>
        {t("submitFlow.status", { count: staged, staged, total })}
      </Text>
    </div>
  );
});
