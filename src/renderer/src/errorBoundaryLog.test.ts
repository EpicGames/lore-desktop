// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { formatBoundaryError } from "./errorBoundaryLog";

describe("formatBoundaryError", () => {
  it("includes the error message and stack", () => {
    const error = new Error("render blew up");
    const line = formatBoundaryError(error, { componentStack: "" });
    expect(line).toContain("render blew up");
    expect(line).toContain(error.stack as string);
  });

  it("includes the React component stack", () => {
    const line = formatBoundaryError(new Error("boom"), {
      componentStack: "\n  at App\n  at Root",
    });
    expect(line).toContain("at App");
    expect(line).toContain("at Root");
  });

  it("handles non-Error throwables", () => {
    const line = formatBoundaryError("string failure", { componentStack: "" });
    expect(line).toContain("string failure");
  });

  it("handles missing errorInfo", () => {
    const line = formatBoundaryError(new Error("boom"));
    expect(line).toContain("boom");
  });
});
