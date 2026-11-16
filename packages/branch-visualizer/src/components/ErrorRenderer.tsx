// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { Button, Text, themeVars } from "@epicgames/eds-react";
import { useTranslation } from "react-i18next";

import i18nInstance from "../config/i18n";
import { spacing } from "../theme/spacing";

export interface IErrorRendererProps {
  error: Error;
}

export const ErrorRenderer = ({ error }: IErrorRendererProps) => {
  const { t } = useTranslation(undefined, { i18n: i18nInstance });

  return (
    <div
      css={{
        maxWidth: "80vw",
        padding: spacing(6),
      }}
    >
      <div
        css={{
          display: "flex",
          alignItems: "center",
        }}
      >
        <div
          css={{
            textAlign: "left",
            position: "relative",
            color: themeVars.color.transparent.light["015"],
            fontSize: "2.375rem",
            fontWeight: 700,
            textTransform: "uppercase",
            letterSpacing: "-2px",
          }}
        >
          {t("error.title")}
        </div>
      </div>
      <Text
        variant="paragraphXL"
        css={{
          textAlign: "left",
          color: themeVars.color.foreground.critical,
          textTransform: "initial",
        }}
      >
        {error.message}
      </Text>
      <Button
        variant="solid"
        onClick={() => window.location.reload()}
        css={{
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          marginTop: spacing(3),
          textTransform: "uppercase",
          fontSize: "0.875rem",
          fontWeight: 600,
          lineHeight: 1,
          width: "96px",
          height: "28px",
          minHeight: "28px",
          letterSpacing: "1px",
          borderRadius: spacing(1),
          backgroundColor: themeVars.color.background.elevated.medium,
          color: themeVars.color.foreground.secondary,
          "&:hover": {
            backgroundColor: themeVars.color.background.elevated.high,
          },
        }}
      >
        {t("error.reload")}
      </Button>
    </div>
  );
};
