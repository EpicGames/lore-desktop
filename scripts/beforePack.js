// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

const { execFileSync } = require("child_process");
const path = require("path");

const ROOT = path.join(__dirname, "..");

// Nightly-only: regenerate resources/CHANGELOG.json so each nightly bundles its
// own changelog. Runs as beforePack, not beforeBuild, because beforeBuild only
// fires during npm rebuild, which is disabled here (npmRebuild: false).
module.exports = function beforePack() {
  if (process.env.BUILD_TYPE !== "nightly") {
    return;
  }

  const revision = process.env.LORE_REVISION_NUMBER;
  if (!revision) {
    throw new Error(
      "LORE_REVISION_NUMBER is required to generate the nightly changelog"
    );
  }

  const pkg = require(path.join(ROOT, "package.json"));
  // Must match extraMetadata.version in electron-builder.config.cjs.
  const version = `${pkg.version}-nightly.${revision}`;

  console.log(`Generating nightly changelog for ${version}`);
  execFileSync(
    process.execPath,
    [
      path.join(ROOT, "scripts", "generate-changelog.mjs"),
      "--write",
      "--version",
      version,
    ],
    { stdio: "inherit", cwd: ROOT }
  );
};
