// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { bundledFontLicenses } from "../lib/bundledFonts.mjs";

const INTER = {
  package: "@fonts/inter",
  name: "Inter",
  version: "3.19",
  license: "OFL-1.1",
  licenseFile: "licenses/inter.license",
};

describe("bundledFontLicenses", () => {
  let repoRoot: string;

  beforeEach(() => {
    repoRoot = mkdtempSync(path.join(os.tmpdir(), "bundled-fonts-"));
  });

  afterEach(() => {
    rmSync(repoRoot, { recursive: true, force: true });
  });

  const write = (file: string, content = "") => {
    const full = path.join(repoRoot, file);
    mkdirSync(path.dirname(full), { recursive: true });
    writeFileSync(full, content);
  };

  const bundled = (name: string) => ({
    name,
    version: "1.0.1",
    path: `node_modules/${name}`,
  });

  const isIgnored = (name: string) => name.startsWith("@fonts/");

  it("returns the license of a configured font whose package is bundled", () => {
    write("licenses/inter.license", "Copyright Inter\r\nOFL text\r\n");

    const { licensed, unlicensed } = bundledFontLicenses({
      fonts: [INTER],
      bundledPackages: [bundled("@fonts/inter")],
      isIgnored,
      repoRoot,
    });

    expect(licensed).toEqual([
      {
        component: "Inter 3.19 (font files from @fonts/inter 1.0.1)",
        spdx: "OFL-1.1",
        text: "Copyright Inter\nOFL text\n",
      },
    ]);
    expect(unlicensed).toEqual([]);
  });

  it("leaves out a configured font whose package is not bundled", () => {
    write("licenses/inter.license", "OFL text\n");

    const { licensed } = bundledFontLicenses({
      fonts: [INTER],
      bundledPackages: [bundled("react")],
      isIgnored,
      repoRoot,
    });

    expect(licensed).toEqual([]);
  });

  it("reports an ignored package that bundles fonts without a configured license", () => {
    write("node_modules/@fonts/mono/files/Mono-Regular.woff2");

    const { unlicensed } = bundledFontLicenses({
      fonts: [INTER],
      bundledPackages: [bundled("@fonts/mono")],
      isIgnored,
      repoRoot,
    });

    expect(unlicensed).toEqual([["@fonts/mono", "1.0.1"]]);
  });

  it("does not report a package the notice already lists by its own license", () => {
    write("node_modules/editor/assets/icons.ttf");

    const { unlicensed } = bundledFontLicenses({
      fonts: [],
      bundledPackages: [bundled("editor")],
      isIgnored,
      repoRoot,
    });

    expect(unlicensed).toEqual([]);
  });

  it("fails when a configured font's license file is missing", () => {
    expect(() =>
      bundledFontLicenses({
        fonts: [INTER],
        bundledPackages: [bundled("@fonts/inter")],
        isIgnored,
        repoRoot,
      })
    ).toThrow(/No license file for the Inter font at licenses\/inter\.license/);
  });
});
