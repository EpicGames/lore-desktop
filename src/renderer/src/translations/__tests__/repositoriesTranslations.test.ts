// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import i18n from "@renderer/utils/i18n";
import { describe, expect, it } from "vitest";

describe("Repositories translations", () => {
  // Main reveals the folder (shell.showItemInFolder) rather than opening it.
  it("labels the folder action as showing, not opening, the folder", () => {
    expect(i18n.t("repositories.showInFolder.tooltip")).toBe("Show in folder");
    expect(
      i18n.t("repositories.showInFolder.failed", {
        name: "game",
        error: "gone",
      })
    ).toBe("Could not show game: gone");
  });
});
