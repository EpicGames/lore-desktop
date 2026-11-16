// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  ArrowRotateRightIcon,
  Button,
  themeVars,
  XMarkCircleFilledIcon,
} from "@epicgames/eds-react";
import log from "electron-log/renderer";
import React from "react";

import { ErrorWithLabel } from "./components/ErrorWithLabel";
import { formatBoundaryError } from "./errorBoundaryLog";
import { CenteredContentLayout } from "./layouts/CenteredContentLayout";
import { spacing } from "./theme/spacing";
import i18n from "./utils/i18n";

import type { CssProps } from "./theme/styles";
import type { ErrorInfo } from "react";

const wrapperStyle: CssProps = {
  height: "100%",
  justifyContent: "center",
  alignItems: "center",
  gap: spacing(4),
};
const ctasWrapperStyle: CssProps = {
  display: "flex",
  justifyContent: "center",
  gap: spacing(4),
};
const errorStyle: CssProps = {
  height: "auto",
};
const iconStyle: CssProps = {
  color: themeVars.color.foreground.critical,
};

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error: error };
  }

  // Record the crash so "Open Logs" actually shows the error that broke the UI.
  componentDidCatch(error: unknown, errorInfo: ErrorInfo) {
    log.error(formatBoundaryError(error, errorInfo));
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleOpenLogs = () => {
    window.api.openLogs();
  };

  render() {
    if (this.state.error) {
      return (
        <CenteredContentLayout rootCss={wrapperStyle}>
          <ErrorWithLabel
            rootCss={errorStyle}
            icon={<XMarkCircleFilledIcon css={iconStyle} />}
            label={i18n.t("global.error")}
          />
          <div css={ctasWrapperStyle}>
            <Button icon={<ArrowRotateRightIcon />} onClick={this.handleReload}>
              {i18n.t("reload")}
            </Button>
            <Button variant="outline" onClick={this.handleOpenLogs}>
              {i18n.t("open-logs")}
            </Button>
          </div>
        </CenteredContentLayout>
      );
    }

    return this.props.children;
  }
}
