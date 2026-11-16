// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createAsyncThunk } from "@reduxjs/toolkit";

import { setConfirmationDialogState } from "../slices/confirmationDialogSlice";

import type { IConfirmationDialogConnectedProps } from "@renderer/components/connected/ConfirmationDialogConnected";

export enum ConfirmationDialogResponse {
  CANCEL = "cancel",
  CONFIRM = "confirm",
}

export interface IConfirmationDialogResponse {
  response: ConfirmationDialogResponse;
}

export const confirmationDialog = createAsyncThunk<
  IConfirmationDialogResponse,
  Omit<IConfirmationDialogConnectedProps, "open" | "onCancel" | "onConfirm">
>("confirmationDialog", (params, thunkApi) => {
  return new Promise((resolve) => {
    const onCancel = () => {
      resolve({ response: ConfirmationDialogResponse.CANCEL });
    };
    const onConfirm = () => {
      resolve({ response: ConfirmationDialogResponse.CONFIRM });
    };

    thunkApi.dispatch(
      setConfirmationDialogState({
        open: true,
        ...params,
        onCancel,
        onConfirm,
      })
    );
  });
});
