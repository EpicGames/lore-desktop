// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { sliceTester } from "@renderer/utils/sliceTester";

import reducer, {
  initialState,
  setConfirmationDialogState,
} from "./confirmationDialogSlice";

describe("confirmationDialogSlice", () => {
  const test = sliceTester(reducer);

  it("Opens a confirmation dialog with title and content provided", () => {
    const payload = {
      open: true,
      title: "my-title",
      content: "my-content",
    };

    const action = setConfirmationDialogState(payload);

    test(initialState, action, {
      open: true,
      title: "my-title",
      content: "my-content",
    });
  });
});
