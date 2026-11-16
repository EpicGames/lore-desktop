// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Records which third-party packages the bundlers put into the app, for
// bundle_licenses.mjs. Vite (main, preload, renderer) and esbuild (plugin
// pages and renderer entries) inline whatever they resolve, whether
// package.json declares it under dependencies or devDependencies, so the pnpm
// production tree alone misses most of the renderer.
//
// Each build writes a manifest of { name, version, path } under MANIFEST_DIR
// (repo-relative, not shipped). bundle_licenses.mjs merges every manifest with
// the production tree, which still covers the main-process dependencies that
// externalizeDepsPlugin leaves in node_modules for electron-builder to ship.

import fs from "node:fs";
import path from "node:path";

export const MANIFEST_DIR = ".licenses";
// Written by bundle_licenses.mjs (the final shipped set), not a bundle manifest.
export const SHIPPED_FILE = "shipped.json";

const NODE_MODULES = "/node_modules/";
// Vite strips the JS side of a stylesheet import, so its module renders 0
// bytes even though its CSS ships in an asset.
const STYLE_MODULE = /\.(css|scss|sass|less|styl)$/;
// esbuild names inputs from non-file namespaces "<namespace>:<path>". A
// single letter is a Windows drive, not a namespace.
const NAMESPACED_INPUT = /^[a-z][\w-]+:/i;

function toPosix(p) {
  return p.replace(/\\/g, "/");
}

// Package directory that owns `file`: everything up to the last node_modules
// segment plus the package name (two segments when scoped). null outside
// node_modules.
export function packageRootOf(file) {
  const normalized = toPosix(file);
  const idx = normalized.lastIndexOf(NODE_MODULES);
  if (idx === -1) return null;
  const head = normalized.slice(0, idx + NODE_MODULES.length);
  const parts = normalized.slice(head.length).split("/");
  const segments = parts[0].startsWith("@") ? 2 : 1;
  const nameParts = parts.slice(0, segments);
  if (nameParts.length !== segments || nameParts.some((p) => !p)) return null;
  return head + nameParts.join("/");
}

// Owning packages for a list of bundled files, deduped by name@version and
// sorted. Reads the installed package.json so an npm: alias reports the real
// package. Throws on a package root without a readable name/version rather
// than dropping it from the notice.
export function packagesForFiles(files, repoRoot) {
  const byKey = new Map();
  const seenRoots = new Set();
  for (const file of files) {
    const root = packageRootOf(file);
    if (!root || seenRoots.has(root)) continue;
    seenRoots.add(root);
    let pkg = null;
    try {
      pkg = JSON.parse(
        fs.readFileSync(path.join(root, "package.json"), "utf-8")
      );
    } catch {
      // handled below
    }
    if (!pkg || !pkg.name || !pkg.version) {
      throw new Error(
        `[bundled-packages] no package.json name/version at ${root} (bundled ${file})`
      );
    }
    const key = `${pkg.name}@${pkg.version}`;
    if (!byKey.has(key)) {
      byKey.set(key, {
        name: pkg.name,
        version: pkg.version,
        path: toPosix(path.relative(repoRoot, root)),
      });
    }
  }
  return [...byKey.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([, value]) => value);
}

// Files under node_modules that a Rollup output bundle rendered code from.
// Module ids may carry a \0 virtual prefix or a ?query from Vite's commonjs
// and asset handling.
export function filesFromRollupBundle(bundle) {
  const files = [];
  for (const output of Object.values(bundle)) {
    if (output.type !== "chunk") continue;
    for (const [id, info] of Object.entries(output.modules)) {
      const file = toPosix(id.replace(/^\0/, "").split("?")[0]);
      if (!file.includes(NODE_MODULES)) continue;
      if (info.renderedLength > 0 || STYLE_MODULE.test(file)) files.push(file);
    }
  }
  return files;
}

// Files under node_modules that contributed bytes to any esbuild output.
// Metafile input paths are relative to the working directory of the build.
export function filesFromMetafile(metafile, cwd) {
  const files = [];
  for (const output of Object.values(metafile.outputs)) {
    for (const [input, info] of Object.entries(output.inputs)) {
      if (info.bytesInOutput === 0 || NAMESPACED_INPUT.test(input)) continue;
      const file = toPosix(path.resolve(cwd, input));
      if (file.includes(NODE_MODULES)) files.push(file);
    }
  }
  return files;
}

// Write <MANIFEST_DIR>/<source>.json. `source` may contain "/" (plugin names).
export function writeManifest(repoRoot, source, packages) {
  const file = path.join(repoRoot, MANIFEST_DIR, `${source}.json`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ source, packages }, null, 2) + "\n");
}

export function clearManifests(repoRoot, subdir) {
  fs.rmSync(path.join(repoRoot, MANIFEST_DIR, subdir), {
    recursive: true,
    force: true,
  });
}

// Every manifest under MANIFEST_DIR → { sources, packages } with packages
// deduped by name@version.
export function readManifests(repoRoot) {
  const root = path.join(repoRoot, MANIFEST_DIR);
  const sources = [];
  const byKey = new Map();
  const visit = (dir) => {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        visit(full);
        continue;
      }
      if (!entry.name.endsWith(".json")) continue;
      if (dir === root && entry.name === SHIPPED_FILE) continue;
      const manifest = JSON.parse(fs.readFileSync(full, "utf-8"));
      sources.push(manifest.source);
      for (const pkg of manifest.packages) {
        const key = `${pkg.name}@${pkg.version}`;
        if (!byKey.has(key)) byKey.set(key, pkg);
      }
    }
  };
  visit(root);
  return { sources, packages: [...byKey.values()] };
}

// Vite plugin: after each build, write the packages that build inlined.
// enforce "pre" so generateBundle runs before Vite's CSS plugin drops
// CSS-only chunks from the bundle. Worker manifests from the previous build
// are dropped at buildStart, before this build bundles its workers.
export function bundledPackagesPlugin(source, repoRoot) {
  return {
    name: "lore:bundled-packages",
    apply: "build",
    enforce: "pre",
    buildStart() {
      clearManifests(repoRoot, `${source}-workers`);
    },
    generateBundle(_options, bundle) {
      const files = filesFromRollupBundle(bundle);
      writeManifest(repoRoot, source, packagesForFiles(files, repoRoot));
    },
  };
}

// Same, for worker.plugins: Vite bundles each `?worker` import as a separate
// Rollup build that the parent build's plugins never see. One manifest per
// worker entry, under <source>-workers/.
export function bundledWorkerPackagesPlugin(source, repoRoot) {
  return {
    name: "lore:bundled-worker-packages",
    enforce: "pre",
    generateBundle(_options, bundle) {
      const entry = Object.values(bundle).find(
        (output) => output.type === "chunk" && output.isEntry
      );
      const files = filesFromRollupBundle(bundle);
      writeManifest(
        repoRoot,
        `${source}-workers/${entry?.name ?? "worker"}`,
        packagesForFiles(files, repoRoot)
      );
    },
  };
}
