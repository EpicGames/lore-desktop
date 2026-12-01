// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createAsyncThunk } from "@reduxjs/toolkit";
import i18n from "@renderer/utils/i18n";

import { addAlertBanner } from "../slices/alertBannersSlice";

export const filesTreeOpenItem = createAsyncThunk<
  void,
  { relativePath: string }
>("filesTree/openItem", async ({ relativePath }, { dispatch }) => {
  try {
    await window.api.openRepositoryItem(relativePath);
  } catch {
    dispatch(
      addAlertBanner({
        id: "open-item-error",
        status: "warning",
        message: i18n.t("filesTree.contextMenu.open.error"),
      })
    );
  }
});
