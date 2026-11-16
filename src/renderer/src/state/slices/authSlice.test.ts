// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { sliceTester } from "@renderer/utils/sliceTester";

import reducer, { initialState, authSuccessful } from "./authSlice";

describe("authSlice", () => {
  const test = sliceTester(reducer);

  it("should handle authSuccessful correctly", () => {
    test(
      initialState,
      authSuccessful({
        remoteId: "remote123",
        token: "token_abc",
      }),
      {
        list: { remote123: "token_abc" },
      }
    );
  });
});
