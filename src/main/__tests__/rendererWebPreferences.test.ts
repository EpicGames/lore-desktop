// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { readdirSync, readFileSync } from "fs";
import path from "path";

import { describe, expect, it } from "vitest";

import { rendererWebPreferences } from "../rendererWebPreferences";

const MAIN_SRC = path.resolve(__dirname, "..");

function mainSourceFiles(): string[] {
  return readdirSync(MAIN_SRC, { recursive: true })
    .map(String)
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f));
}

describe("rendererWebPreferences", () => {
  it("runs the renderer sandboxed and isolated", () => {
    const prefs = rendererWebPreferences("/app/out/main", true);
    expect(prefs.sandbox).toBe(true);
    expect(prefs.contextIsolation).toBe(true);
    expect(prefs.nodeIntegration).toBe(false);
  });

  it("loads the preload built next to the main bundle", () => {
    expect(rendererWebPreferences("/app/out/main", true).preload).toBe(
      path.join("/app/out/preload/index.js")
    );
  });

  it("allows DevTools only in unpackaged builds", () => {
    expect(rendererWebPreferences("/m", true).devTools).toBe(false);
    expect(rendererWebPreferences("/m", false).devTools).toBe(true);
  });

  it("is used by every window and view in main that loads the preload", () => {
    const index = readFileSync(path.join(MAIN_SRC, "index.ts"), "utf8");
    const uses = index.match(
      /webPreferences: rendererWebPreferences\(__dirname, app\.isPackaged\)/g
    );
    expect(uses).toHaveLength(2);
  });

  it("no main source disables the sandbox or context isolation, or enables Node integration", () => {
    const offenders = mainSourceFiles().filter((file) => {
      const source = readFileSync(path.join(MAIN_SRC, file), "utf8");
      return (
        /sandbox:\s*false/.test(source) ||
        /nodeIntegration:\s*true/.test(source) ||
        /contextIsolation:\s*false/.test(source)
      );
    });
    expect(offenders).toEqual([]);
  });
});
