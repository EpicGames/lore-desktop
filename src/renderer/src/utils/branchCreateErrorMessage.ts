// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { getErrorMessage, isLocalModificationsError } from "@shared/loreErrors";

// Shared by the host form and repository.create so both New Branch dialogs
// show the same text.
export function branchCreateErrorMessage(
  error: unknown,
  t: (key: string) => string
): string {
  const message = getErrorMessage(error) ?? String(error);
  return isLocalModificationsError(message)
    ? t("branches.dialog.error.localModifications")
    : message;
}
