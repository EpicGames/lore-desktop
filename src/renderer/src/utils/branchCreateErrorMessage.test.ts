// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { branchCreateErrorMessage } from "./branchCreateErrorMessage";

const t = (key: string) => `t:${key}`;
const TRANSLATED = "t:branches.dialog.error.localModifications";

const LOCAL_MODIFICATIONS =
  "Local modifications prevent synchronization at /Users/ci-user/work/Lore/lore-revision/src/fs/realize.rs:1016:47 at /Users/ci-user/work/Lore/lore-revision/src/repository.rs:3260 - Failed to synchronize state during branch switch";

describe("branchCreateErrorMessage", () => {
  it("replaces the raw local-modifications error with user-facing text", () => {
    expect(branchCreateErrorMessage(new Error(LOCAL_MODIFICATIONS), t)).toBe(
      TRANSLATED
    );
  });

  it("matches the Windows-style message from older builds", () => {
    expect(
      branchCreateErrorMessage(
        new Error(
          "Local modifications prevent synchronization at lore-revision\\src\\fs\\realize.rs:804:47 at lore-revision\\src\\repository.rs:3187 - Failed to synchronize state during branch switch"
        ),
        t
      )
    ).toBe(TRANSLATED);
  });

  it("reads the message off an RTK SerializedError", () => {
    expect(branchCreateErrorMessage({ message: LOCAL_MODIFICATIONS }, t)).toBe(
      TRANSLATED
    );
  });

  it("passes other errors through unchanged", () => {
    expect(
      branchCreateErrorMessage(new Error("Branch already exists"), t)
    ).toBe("Branch already exists");
  });
});
