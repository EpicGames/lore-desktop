// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  Button,
  CloudArrowDownIcon,
  FolderIcon,
  PlusIcon,
  Text,
  Tooltip,
} from "@epicgames/eds-react";
import { spacing } from "@renderer/theme/spacing";
import { type CssProps } from "@renderer/theme/styles";
import { useTranslation } from "react-i18next";

interface LandingActionsProps {
  onClone?: () => void;
  // When the Clone button is disabled, the reason to surface on hover
  // (e.g. no remote configured). Ignored while Clone is enabled.
  cloneTooltip?: string;
  onAddExisting?: () => void;
  onCreateNew?: () => void;
  errorText?: string | null;
}

const containerStyle: CssProps = {
  display: "flex",
  flexDirection: "column",
  gap: spacing(2),
  marginTop: spacing(4),
};

const buttonStyle: CssProps = {
  width: "302px",
  justifyContent: "flex-start",
};

// A disabled <button> swallows pointer events, so the Tooltip trigger has to
// be the wrapper, and the button must let hover pass through to it.
const disabledCloneWrapperStyle: CssProps = {
  cursor: "not-allowed",
};
const disabledCloneButtonStyle: CssProps = {
  pointerEvents: "none",
};

export function LandingActions({
  onClone,
  cloneTooltip,
  onAddExisting,
  onCreateNew,
  errorText,
}: LandingActionsProps) {
  const { t } = useTranslation();
  const cloneDisabled = !onClone;
  return (
    <div css={containerStyle}>
      <Tooltip label={cloneTooltip ?? ""} disabled={!cloneTooltip}>
        <div css={cloneDisabled ? disabledCloneWrapperStyle : undefined}>
          <Button
            variant="outline"
            icon={<CloudArrowDownIcon />}
            css={[
              buttonStyle,
              cloneDisabled ? disabledCloneButtonStyle : undefined,
            ]}
            size="lg"
            onClick={onClone}
            disabled={cloneDisabled}
          >
            {t("landing.button.cloneRepository")}
          </Button>
        </div>
      </Tooltip>
      <Button
        variant="outline"
        icon={<PlusIcon />}
        css={buttonStyle}
        size="lg"
        onClick={onCreateNew}
        disabled={!onCreateNew}
      >
        {t("landing.button.createLocalRepository")}
      </Button>
      <Button
        variant="outline"
        icon={<FolderIcon />}
        css={buttonStyle}
        size="lg"
        onClick={onAddExisting}
        disabled={!onAddExisting}
      >
        {t("landing.button.addLocalRepository")}
      </Button>
      {errorText ? (
        <Text variant="uiSM" color="critical">
          {errorText}
        </Text>
      ) : null}
    </div>
  );
}
