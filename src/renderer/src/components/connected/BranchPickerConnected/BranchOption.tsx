// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { CheckIcon, Tag, Text, themeVars } from "@epicgames/eds-react";
import { spacing } from "@renderer/theme/spacing";
import { memo, useCallback } from "react";
import { useTranslation } from "react-i18next";

import type { LoreBranchListEntryEventData } from "@lore-vcs/sdk/types/events";
import type { CssProps } from "@renderer/theme/styles";
import type { KeyboardEvent } from "react";

const optionContentCss: CssProps = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  padding: spacing(1),
  borderRadius: themeVars.size.borderRadius[3],
  minWidth: "240px",
  minHeight: "26px",
  cursor: "pointer",
  "&:hover": {
    backgroundColor: themeVars.color.background.fill.transparent.hover,
  },
};

const activeOptionContentCss: CssProps = {
  ...optionContentCss,
  backgroundColor: themeVars.color.background.fill.transparent.hover,
};

const optionTextContentStyle: CssProps = {
  display: "flex",
  alignItems: "center",
  gap: spacing(2),
  overflowWrap: "anywhere",
};

const currentPaddingStyle = { paddingLeft: spacing(1) };
const defaultPaddingStyle = { paddingLeft: spacing(7) };

interface IBranchOptionContentProps {
  id?: string;
  branch: LoreBranchListEntryEventData;
  isCurrent: boolean;
  isActive?: boolean;
  isDefault?: boolean;
  onClick?: (branch: LoreBranchListEntryEventData) => void;
}

export const BranchOption = memo(function BranchOption({
  id,
  branch,
  isCurrent,
  isActive,
  isDefault,
  onClick,
}: IBranchOptionContentProps) {
  const { t } = useTranslation();
  const handleSwitch = useCallback(() => {
    if (onClick) {
      onClick(branch);
    }
  }, [branch, onClick]);

  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        handleSwitch();
      }
    },
    [handleSwitch]
  );

  return (
    <div
      id={id}
      css={isActive ? activeOptionContentCss : optionContentCss}
      role="option"
      tabIndex={-1}
      aria-selected={isCurrent}
      data-active={isActive ? "true" : undefined}
      onClick={handleSwitch}
      onKeyDown={handleKeyDown}
    >
      <div
        css={optionTextContentStyle}
        style={isCurrent ? currentPaddingStyle : defaultPaddingStyle}
      >
        {isCurrent && <CheckIcon size={16} />}
        <Text variant="uiMD">{branch.name}</Text>
      </div>
      {isDefault && <Tag size="sm" label={t("default")} />}
    </div>
  );
});
