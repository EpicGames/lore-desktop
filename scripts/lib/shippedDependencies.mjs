// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// The pnpm production dependency walk (deps + optionalDeps, never peerDeps,
// matching electron-builder). bundle_licenses.mjs builds the shipped notice from
// it; anything else that lists shipped packages should reuse this walk so they
// agree on what ships.

import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { execFileSync } from "node:child_process";

export function die(message) {
  console.error(message);
  process.exit(1);
}

export function readJSON(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf-8"));
  } catch {
    return null;
  }
}

// The repo's public notice config (product name, pnpm filter and ignore lists),
// read by the build.
export const LICENSES_CONFIG_FILENAME = "licenses.config.json";

export function shouldIgnore(name, ignoredDeps, ignoredPrefixes) {
  if (ignoredDeps.includes(name)) return true;
  return ignoredPrefixes.some((p) => name.startsWith(p));
}

// Edges a package ships: deps + optionalDeps + alwaysInclude. null = unreadable
// package.json → "don't filter" (fall back to pnpm's tree).
export function shippedChildNames(installPath, alwaysInclude) {
  if (!installPath) return null;
  const pkg = readJSON(path.join(installPath, "package.json"));
  if (pkg === null) return null;
  return new Set([
    ...Object.keys(pkg.dependencies || {}),
    ...Object.keys(pkg.optionalDependencies || {}),
    ...alwaysInclude,
  ]);
}

// Deterministic DFS, dedup by name@version (sorted iteration → independent of
// pnpm's key order). opts.traverseIgnored: recurse through ignored internal
// packages to reach their third-party children (bundle) vs skip them (collector).
// opts.backfill: merge richer metadata across a package's repeated occurrences.
export function walkDependencies(
  deps,
  opts,
  parent = null,
  cache = null,
  walked = null
) {
  const {
    ignoredDeps,
    ignoredPrefixes,
    alwaysInclude,
    traverseIgnored,
    backfill,
  } = opts;
  if (cache === null) cache = {};
  if (walked === null) walked = new Set();

  for (const name of Object.keys(deps).sort()) {
    const info = deps[name];
    const ignored = shouldIgnore(name, ignoredDeps, ignoredPrefixes);
    if (ignored && !traverseIgnored) continue;

    const rawSub = info.dependencies || {};
    const allowed = shippedChildNames(info.path, alwaysInclude);
    const subDeps = {};
    for (const [n, v] of Object.entries(rawSub)) {
      if (allowed !== null && !allowed.has(n)) continue;
      if (!traverseIgnored && shouldIgnore(n, ignoredDeps, ignoredPrefixes))
        continue;
      subDeps[n] = v;
    }
    const subNames = Object.keys(subDeps).sort();

    const key = `${name}@${info.version}`;
    if (!ignored) {
      const existing = cache[key];
      if (existing === undefined) {
        cache[key] = {
          name,
          version: info.version,
          from: info.from ?? name,
          description: info.description ?? null,
          license: info.license ?? null,
          repository: info.repository ?? null,
          path: info.path ?? null,
          parent,
          sub_dep_names: subNames.length ? subNames : null,
        };
      } else {
        if (parent === null) existing.parent = null;
        if (backfill) {
          if (subNames.length && !existing.sub_dep_names)
            existing.sub_dep_names = subNames;
          for (const field of [
            "from",
            "description",
            "license",
            "repository",
            "path",
          ]) {
            if (!existing[field] && info[field]) existing[field] = info[field];
          }
        }
      }
    }

    if (subNames.length && !walked.has(key)) {
      walked.add(key);
      walkDependencies(subDeps, opts, ignored ? parent : name, cache, walked);
    }
  }
  return cache;
}

// `pnpm --filter <filter> list --prod --json --long --depth=<depth>`, parsed.
// Fails cleanly on missing pnpm / non-zero exit / non-JSON instead of crashing.
export function runPnpmList(filter, cwd, depth) {
  const args = [
    "--filter",
    filter,
    "list",
    "--prod",
    "--json",
    "--long",
    `--depth=${depth}`,
  ];
  console.error(`Running: pnpm ${args.join(" ")}\n  cwd: ${cwd}`);
  let stdout;
  try {
    stdout = execFileSync("pnpm", args, {
      cwd,
      encoding: "utf-8",
      maxBuffer: 256 * 1024 * 1024,
      // pnpm is pnpm.cmd on Windows, which only resolves through a shell. args
      // are fixed strings from this script and the config, nothing user-supplied.
      shell: process.platform === "win32",
    });
  } catch (err) {
    if (err.code === "ENOENT") {
      die("pnpm not found on PATH — install pnpm or run via `pnpm`/`npm run`.");
    }
    die(`pnpm list failed (exit ${err.status}):\n${err.stderr || err.message}`);
  }
  let projects;
  try {
    projects = JSON.parse(stdout);
  } catch {
    return die(`pnpm list returned non-JSON output:\n${stdout.slice(0, 500)}`);
  }
  return expandDeduped(projects);
}

// pnpm lists a package's children only at its first occurrence and marks later
// ones `deduped` without them. That first occurrence can sit in a subtree the
// walk skips (electron's installer toolchain), which dropped ms from the debug
// electron-updater ships, so point every stub at its full listing.
export function expandDeduped(projects) {
  const full = Object.create(null);
  const index = (deps) => {
    for (const [name, info] of Object.entries(deps ?? {})) {
      const key = `${name}@${info.version}`;
      if (info.deduped || key in full) continue;
      full[key] = info.dependencies;
      index(info.dependencies);
    }
  };
  const fill = (deps) => {
    for (const [name, info] of Object.entries(deps ?? {})) {
      if (!info.deduped) fill(info.dependencies);
      else if (!info.dependencies)
        info.dependencies = full[`${name}@${info.version}`];
    }
  };
  for (const project of projects) index(project.dependencies);
  for (const project of projects) fill(project.dependencies);
  return projects;
}
