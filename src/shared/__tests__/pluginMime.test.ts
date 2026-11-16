// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { mimeForPath } from "../pluginMime";

describe("mimeForPath", () => {
  it.each([
    [".wasm", "/plugins/@scope/name/dist/engine.wasm", "application/wasm"],
    [".js", "/plugins/@scope/name/dist/main.js", "text/javascript"],
    [".css", "/plugins/@scope/name/dist/main.css", "text/css"],
  ])("serves %s as %s", (_ext, filePath, expected) => {
    expect(mimeForPath(filePath)).toBe(expected);
  });

  it("is case-insensitive about the extension", () => {
    expect(mimeForPath("/dist/Engine.WASM")).toBe("application/wasm");
  });

  it("falls back to octet-stream for an unknown extension", () => {
    expect(mimeForPath("/dist/engine.wasmx")).toBe("application/octet-stream");
  });
});
