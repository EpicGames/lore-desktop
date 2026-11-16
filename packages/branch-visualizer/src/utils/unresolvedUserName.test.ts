// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { unresolvedUserName } from "./unresolvedUserName";

describe("unresolvedUserName", () => {
  it("returns the bracketed translated unknown-user placeholder", () => {
    expect(unresolvedUserName()).toBe("[Unknown user]");
  });
});
