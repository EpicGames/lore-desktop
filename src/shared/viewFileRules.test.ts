// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { splitViewFileContent } from "./viewFileRules";

describe("splitViewFileContent", () => {
  it("splits on newlines", () => {
    expect(splitViewFileContent("frontend/*\nbackend/*")).toEqual([
      "frontend/*",
      "backend/*",
    ]);
  });

  it("drops a trailing newline's empty line", () => {
    expect(splitViewFileContent("frontend/*\nbackend/*\n")).toEqual([
      "frontend/*",
      "backend/*",
    ]);
  });

  it("drops blank lines anywhere in the content", () => {
    expect(splitViewFileContent("frontend/*\n\nbackend/*\n\n")).toEqual([
      "frontend/*",
      "backend/*",
    ]);
  });

  it("returns an empty array for empty content", () => {
    expect(splitViewFileContent("")).toEqual([]);
  });
});
