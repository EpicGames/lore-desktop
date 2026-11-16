// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  IconButton,
  StackedSquaresIcon,
  themeVars,
  Tooltip,
} from "@epicgames/eds-react";
import { useSetTimeout } from "@renderer/hooks/useSetTimeout";
import { useCallback, useState } from "react";
import { Trans, useTranslation } from "react-i18next";

import type { TooltipProps } from "@epicgames/eds-react";
import type { CssProps } from "@renderer/theme/styles";
import type { ReactNode } from "react";
import type React from "react";

const COPY_SUCCESS_TIMEOUT = 1000;

const iconButtonStyle: CssProps = {
  width: themeVars.size.dimension.px[20],
  height: themeVars.size.dimension.px[20],
};

interface ICopyToClipboardButtonProps {
  suppliedTooltipText?: string;
  clipboardContents: string;
  icon?: ReactNode;
  tooltipCss?: CssProps;
  buttonCss?: CssProps;
  tooltipAlign?: TooltipProps["align"];
  disabled?: boolean;
}

const defaultCopyIcon = <StackedSquaresIcon />;

export const CopyToClipboardButton = ({
  clipboardContents,
  icon = defaultCopyIcon,
  suppliedTooltipText,
  tooltipCss = {},
  buttonCss = {},
  tooltipAlign = "center",
  disabled = false,
}: ICopyToClipboardButtonProps) => {
  const { t } = useTranslation();
  const tooltipText = suppliedTooltipText || t("copy");
  const [copySuccess, setCopySuccess] = useState(false);
  const [mouseIn, setMouseIn] = useState(false);
  const { startTimeout: setCopySuccessDelayed } = useSetTimeout<
    [value: boolean]
  >(
    useCallback((value) => {
      setCopySuccess(value);
    }, []),
    COPY_SUCCESS_TIMEOUT
  );

  const handleClick = useCallback(
    (e: React.MouseEvent) => {
      void navigator.clipboard.writeText(clipboardContents);
      setCopySuccess(true);
      setCopySuccessDelayed(false);
      e.preventDefault();
      e.stopPropagation();
    },
    [clipboardContents, setCopySuccessDelayed]
  );

  return (
    <Tooltip
      open={copySuccess || mouseIn}
      label={copySuccess ? <Trans i18nKey={"copied"} t={t} /> : tooltipText}
      css={tooltipCss}
      align={tooltipAlign}
    >
      <IconButton
        aria-label="copy-to-clipboard"
        onClick={handleClick}
        icon={icon}
        variant="ghost"
        css={[iconButtonStyle, buttonCss]}
        disabled={disabled}
        onMouseEnter={() => setMouseIn(true)}
        onMouseLeave={() => setMouseIn(false)}
      />
    </Tooltip>
  );
};
