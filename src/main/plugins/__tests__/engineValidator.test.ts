// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it, vi } from "vitest";

import { describeValidationFailure, validateEngine } from "../engineValidator";

vi.mock("electron", () => ({
  app: { getVersion: () => "0.1.2" },
}));

describe("validateEngine", () => {
  it("accepts a matching range", () => {
    expect(validateEngine("1.3.0", "^1.0.0")).toEqual({ ok: true });
  });

  it("rejects a host-range mismatch", () => {
    const result = validateEngine("1.3.0", "^2.0.0");
    expect(result).toEqual({
      ok: false,
      reason: "host-mismatch",
      hostVersion: "1.3.0",
      range: "^2.0.0",
    });
  });

  it("rejects an unparseable range", () => {
    const result = validateEngine("1.3.0", "not-a-range");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("invalid-range");
  });

  it("rejects an empty range", () => {
    const result = validateEngine("1.3.0", "");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("invalid-range");
  });

  it("accepts an exact version match", () => {
    expect(validateEngine("1.3.0", "1.3.0")).toEqual({ ok: true });
  });

  it("describes host-mismatch failures with both versions", () => {
    const failure = {
      ok: false as const,
      reason: "host-mismatch" as const,
      hostVersion: "1.3.0",
      range: "^99.0.0",
    };
    const msg = describeValidationFailure(failure);
    expect(msg).toContain("1.3.0");
    expect(msg).toContain("^99.0.0");
  });
});
