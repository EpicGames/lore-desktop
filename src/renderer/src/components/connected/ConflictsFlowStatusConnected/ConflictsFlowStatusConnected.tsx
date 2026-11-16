// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { Text, themeVars } from "@epicgames/eds-react";
import { useAppSelector } from "@renderer/state/hooks";
import { lastLoadedRepositoryConflictsCountSelector } from "@renderer/state/selectors/lastLoadedRepositoryConflictsCountSelector";
import { spacing } from "@renderer/theme/spacing";
import { memo } from "react";
import { useTranslation } from "react-i18next";

import type { CssProps } from "@renderer/theme/styles";

const statusWrapperStyle: CssProps = {
  padding: spacing(0, 2, 2),
};

const statusRequirementTextStyle: CssProps = {
  color: themeVars.color.foreground.critical,
};

const statusTextStyle: CssProps = {
  color: themeVars.color.foreground.secondary,
};

export const ConflictsFlowStatusConnected = memo(() => {
  const { t } = useTranslation();
  const { unresolved, total } = useAppSelector(
    lastLoadedRepositoryConflictsCountSelector
  );

  if (!total) {
    return null;
  }

  return (
    <div css={statusWrapperStyle}>
      {unresolved ? (
        <Text variant="paragraphXS" css={statusRequirementTextStyle}>
          {t("conflicts.requirement", { count: unresolved })}
        </Text>
      ) : null}
      <Text variant="paragraphXS" css={statusTextStyle}>
        {t("conflicts.status", { count: unresolved, unresolved, total })}
      </Text>
    </div>
  );
});
