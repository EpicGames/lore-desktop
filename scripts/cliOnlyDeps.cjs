// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Packages only command-line tools use, never the app. The `lore-plugin` CLI's
// prompts and bundler are dependencies of @lore-vcs/desktop-plugins-sdk, which
// plugins load at runtime; js-yaml (via electron-updater) uses argparse only in
// its CLI. electron-builder still copies every production dependency, so
// electron-builder.config.cjs excludes these from packaging and
// bundle_licenses.mjs from the notice.

const fs = require("fs");
const path = require("path");

const CLI_ONLY_ROOTS = [
  "@inquirer/input",
  "@inquirer/select",
  "argparse",
  "esbuild",
];

function readJSON(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

// Node resolution: nearest node_modules/<name> walking up from fromDir.
function resolveDir(name, fromDir) {
  for (let dir = fromDir; ; dir = path.dirname(dir)) {
    const candidate = path.join(dir, "node_modules", name);
    if (fs.existsSync(path.join(candidate, "package.json"))) {
      return fs.realpathSync(candidate);
    }
    if (path.dirname(dir) === dir) return null;
  }
}

// Package names reachable from `roots` (each resolved from its own dir) along
// dependencies + optionalDependencies, never entering a package named in
// `stopAt`. `stopped` collects where each stop was hit, so it can be walked
// from the right place: under pnpm, @inquirer/input only resolves from the
// plugin SDK's directory, not from the repo root.
function reachableNames(roots, stopAt, stopped = []) {
  const names = new Set();
  const seen = new Set();
  const visit = (name, from) => {
    if (stopAt.has(name)) {
      stopped.push([name, from]);
      return;
    }
    const dir = resolveDir(name, from);
    if (!dir || seen.has(dir)) return;
    seen.add(dir);
    names.add(name);
    const pkg = readJSON(path.join(dir, "package.json")) ?? {};
    for (const child of Object.keys({
      ...pkg.dependencies,
      ...pkg.optionalDependencies,
    })) {
      visit(child, dir);
    }
  };
  for (const [name, from] of roots) visit(name, from);
  return names;
}

// Names reachable only through `cliRoots`. A name some runtime package also
// reaches (semver, …) is kept, at every version, so excluding by name can never
// remove something the app requires.
function cliOnlyPackages(repoRoot, cliRoots = CLI_ONLY_ROOTS) {
  const pkg = readJSON(path.join(repoRoot, "package.json")) ?? {};
  const roots = Object.keys({
    ...pkg.dependencies,
    ...pkg.optionalDependencies,
  }).map((name) => [name, repoRoot]);
  const stopped = [];
  const runtime = reachableNames(roots, new Set(cliRoots), stopped);
  const cliOnly = new Set();
  for (const name of reachableNames(stopped, new Set())) {
    if (!runtime.has(name)) cliOnly.add(name);
  }
  return [...cliOnly].sort();
}

module.exports = { cliOnlyPackages };
