// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import {
  hasNoPreciseExtension,
  isSupportedMarkdown,
} from "./isSupportedMarkdown";

describe("isSupportedMarkdown", () => {
  it("treats markdown extensions as markdown", () => {
    expect(isSupportedMarkdown("notes.md")).toBe(true);
    expect(isSupportedMarkdown("docs/README.markdown")).toBe(true);
  });

  it("treats README (any case) as markdown", () => {
    expect(isSupportedMarkdown("README")).toBe(true);
    expect(isSupportedMarkdown("src/readme")).toBe(true);
  });

  it("treats extensionless files as markdown", () => {
    expect(isSupportedMarkdown("DCO")).toBe(true);
    expect(isSupportedMarkdown("LICENSE")).toBe(true);
  });

  it("rejects dotfiles with a single leading dot", () => {
    expect(isSupportedMarkdown(".gitignore")).toBe(false);
  });

  it("rejects recognized non-markdown extensions", () => {
    expect(isSupportedMarkdown("clippy.toml")).toBe(false);
    expect(isSupportedMarkdown("main.ts")).toBe(false);
  });
});

describe("hasNoPreciseExtension", () => {
  it("is true for files with no precise extension", () => {
    expect(hasNoPreciseExtension("DCO")).toBe(true);
    expect(hasNoPreciseExtension("LICENSE")).toBe(true);
  });

  it("is false for real markdown (keeps the toggle)", () => {
    expect(hasNoPreciseExtension("notes.md")).toBe(false);
  });

  it("is false for files with a recognized language", () => {
    expect(hasNoPreciseExtension("clippy.toml")).toBe(false);
    expect(hasNoPreciseExtension("main.ts")).toBe(false);
  });

  it("is false for dotfiles", () => {
    expect(hasNoPreciseExtension(".gitignore")).toBe(false);
  });
});
