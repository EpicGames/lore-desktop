// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createAsyncThunk } from "@reduxjs/toolkit";
import i18n from "@renderer/utils/i18n";

import { addAlertBanner } from "../slices/alertBannersSlice";

export const filesTreeOpenItemWith = createAsyncThunk<
  void,
  { relativePath: string }
>("filesTree/openItemWith", async ({ relativePath }, { dispatch }) => {
  try {
    await window.api.openRepositoryItemWith(relativePath);
  } catch {
    dispatch(
      addAlertBanner({
        id: "open-item-with-error",
        status: "warning",
        message: i18n.t("filesTree.contextMenu.openWith.error"),
      })
    );
  }
});
