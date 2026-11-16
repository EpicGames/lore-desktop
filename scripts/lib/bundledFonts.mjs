// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Font files reach the app inside first-party packages that the notice ignores
// and that carry no license file, so licenses.config.json names each font's
// license instead.

import fs from "node:fs";
import path from "node:path";

const FONT_FILE = /\.(woff2?|ttf|otf)$/i;

function shipsFontFiles(dir) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return false;
  }
  return entries.some((entry) =>
    entry.isDirectory()
      ? entry.name !== "node_modules" &&
        shipsFontFiles(path.join(dir, entry.name))
      : FONT_FILE.test(entry.name)
  );
}

function readLicenseText(repoRoot, font) {
  try {
    return fs
      .readFileSync(path.resolve(repoRoot, font.licenseFile), "utf-8")
      .replace(/\r\n?/g, "\n");
  } catch {
    throw new Error(
      `No license file for the ${font.name} font at ${font.licenseFile}`
    );
  }
}

// → { licensed: [{ component, spdx, text }], unlicensed: [[name, version]] }.
// `licensed` holds the configured fonts whose package a bundle inlines.
// `unlicensed` holds inlined packages the notice ignores that ship font files
// without a configured license.
export function bundledFontLicenses({
  fonts,
  bundledPackages,
  isIgnored,
  repoRoot,
}) {
  const fontByPackage = Object.create(null);
  for (const font of fonts) fontByPackage[font.package] = font;

  const licensed = [];
  const unlicensed = [];
  for (const pkg of bundledPackages) {
    const font = fontByPackage[pkg.name];
    if (font) {
      licensed.push({
        component: `${font.name} ${font.version} (font files from ${pkg.name} ${pkg.version})`,
        spdx: font.license,
        text: readLicenseText(repoRoot, font),
      });
    } else if (
      isIgnored(pkg.name) &&
      shipsFontFiles(path.resolve(repoRoot, pkg.path))
    ) {
      unlicensed.push([pkg.name, pkg.version]);
    }
  }
  return { licensed, unlicensed };
}
