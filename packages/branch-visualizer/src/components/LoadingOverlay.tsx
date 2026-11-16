// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { css, keyframes } from "@emotion/react";
import { Text, themeVars } from "@epicgames/eds-react";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useSelector } from "react-redux";

import i18nInstance from "../config/i18n";
import { selectLanguageReceived } from "../state/selectors/selectLanguage";
import { spacing } from "../theme/spacing";

interface ILoadingOverlayProps {
  isLoading: boolean;
  current?: number;
  total?: number;
}

// Spinner animation
const spin = keyframes`
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
`;

const overlayStyles = css({
  position: "absolute",
  top: 0,
  left: 0,
  right: 0,
  bottom: 0,
  backgroundColor: "rgba(0, 0, 0, 0.7)",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  zIndex: 100,
  pointerEvents: "auto",
  transition: "opacity 300ms ease-out",
});

const messageBoxStyles = css({
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  gap: spacing(3),
  padding: spacing(4, 8),
  backgroundColor: "#1a1a1a",
  border: `1px solid ${themeVars.color.transparent.dark["100"]}`,
  borderRadius: spacing(2),
  fontSize: "0.8125rem",
  color: "#e0e0e0",
});

const progressStyles = css({
  fontVariantNumeric: "tabular-nums",
});

const spinnerStyles = css({
  width: "20px",
  height: "20px",
  border: "3px solid rgba(255, 255, 255, 0.2)",
  borderTop: "3px solid #0078d4",
  borderRadius: "50%",
  animation: `${spin} 0.8s linear infinite`,
});

export const LoadingOverlay: React.FC<ILoadingOverlayProps> = ({
  isLoading,
  current = 0,
  total = 0,
}) => {
  const { t } = useTranslation(undefined, { i18n: i18nInstance });
  const languageReceived = useSelector(selectLanguageReceived);

  const overlay = useMemo(() => {
    if (!isLoading) return null;

    return (
      <div css={overlayStyles} data-testid="loading-overlay">
        <div css={messageBoxStyles}>
          <div
            css={spinnerStyles}
            role="status"
            aria-label={languageReceived ? t("loading.ariaLabel") : undefined}
          />
          {languageReceived &&
            (total > 0 ? (
              <Text
                variant="uiMD"
                css={progressStyles}
                data-testid="loading-progress"
              >
                {t("loading.branchesProgress", { current, total })}
              </Text>
            ) : (
              <Text variant="uiMD">{t("loading.fetchingBranches")}</Text>
            ))}
        </div>
      </div>
    );
  }, [isLoading, t, languageReceived, current, total]);

  return overlay;
};
