// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { formatInvokeEnd } from "./loreInvokeLog";

const args = { loreLibCall: "fileDiff", commandId: "01ABC" } as const;

describe("formatInvokeEnd", () => {
  it("reports status and rounded duration", () => {
    expect(
      formatInvokeEnd(args, { status: 0, cancelled: false, durationMs: 1234.6 })
    ).toBe("Lore (fileDiff) 01ABC ended: status 0 in 1235 ms");
  });

  it("reports a failing status", () => {
    expect(
      formatInvokeEnd(args, { status: 1, cancelled: false, durationMs: 5 })
    ).toBe("Lore (fileDiff) 01ABC ended: status 1 in 5 ms");
  });

  it("reports cancellation instead of the status", () => {
    expect(
      formatInvokeEnd(args, { status: 1, cancelled: true, durationMs: 40 })
    ).toBe("Lore (fileDiff) 01ABC ended: cancelled in 40 ms");
  });
});
