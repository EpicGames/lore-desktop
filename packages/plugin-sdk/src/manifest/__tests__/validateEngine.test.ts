// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { describeValidationFailure, validateEngine } from "../validateEngine";

describe("validateEngine", () => {
  it("accepts a matching range", () => {
    expect(validateEngine("1.3.0", "^1.0.0")).toEqual({ ok: true });
  });

  it("reports a host-range mismatch with both sides", () => {
    expect(validateEngine("1.3.0", "^2.0.0")).toEqual({
      ok: false,
      reason: "host-mismatch",
      hostVersion: "1.3.0",
      range: "^2.0.0",
    });
  });

  it("rejects an unparseable range", () => {
    expect(validateEngine("1.3.0", "not-a-range")).toEqual({
      ok: false,
      reason: "invalid-range",
      range: "not-a-range",
    });
  });

  it("rejects an empty range", () => {
    expect(validateEngine("1.3.0", "")).toEqual({
      ok: false,
      reason: "invalid-range",
      range: "",
    });
  });

  // Nightly builds are stamped `<version>-nightly.N`, and semver excludes
  // prerelease versions from a plain range unless includePrerelease is set.
  it("accepts a prerelease host version", () => {
    expect(validateEngine("1.3.0-nightly.1", "^1.0.0")).toEqual({ ok: true });
  });
});

describe("describeValidationFailure", () => {
  it("describes an invalid range", () => {
    const msg = describeValidationFailure({
      ok: false,
      reason: "invalid-range",
      range: "not-a-range",
    });
    expect(msg).toContain("not a valid semver range");
    expect(msg).toContain("not-a-range");
  });

  it("describes a host mismatch with both versions", () => {
    const msg = describeValidationFailure({
      ok: false,
      reason: "host-mismatch",
      hostVersion: "1.3.0",
      range: "^99.0.0",
    });
    expect(msg).toContain("1.3.0");
    expect(msg).toContain("^99.0.0");
  });
});
