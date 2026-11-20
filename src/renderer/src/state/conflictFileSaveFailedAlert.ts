// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import i18nInstance from "@renderer/utils/i18n";

import { addAlertBanner } from "./slices/alertBannersSlice";

const CONFLICT_FILE_SAVE_FAILED_ALERT_ID = "conflict-file-save-failed";

// The resolution state is already updated when a save fails, so without this
// the conflict looks resolved while the file on disk is unchanged.
export const conflictFileSaveFailedAlert = (filePath: string) =>
  addAlertBanner({
    id: `${CONFLICT_FILE_SAVE_FAILED_ALERT_ID}-${filePath}`,
    status: "critical",
    message: i18nInstance.t("filesTree.files.conflictingTextFile.saveFailed", {
      filePath,
    }),
  });
