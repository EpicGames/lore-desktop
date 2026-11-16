// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type { ErrorInfo } from "react";

// Build the log line for a React error caught by the ErrorBoundary, so the crash
// that triggered the "Open Logs" screen is actually recorded in the log file.
export function formatBoundaryError(
  error: unknown,
  errorInfo?: ErrorInfo
): string {
  const detail =
    error instanceof Error ? error.stack || error.message : String(error);
  const componentStack = errorInfo?.componentStack
    ? ` | componentStack:${errorInfo.componentStack}`
    : "";
  return `React render crash | ${detail}${componentStack}`;
}
