// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Builds every plugin under packages/plugins/ (or under --root <path>) with
// lore-plugin build's buildOnce, so in-tree and out-of-tree plugins share one
// builder: one set of esbuild options, refusals and output staging. The host
// differs from the CLI only in its options: renderer sourcemaps are linked,
// because the dev server serves in-tree plugin bundles through /@fs and the
// maps beside them.

import {
  existsSync,
  readFileSync,
  readdirSync,
  statSync,
  symlinkSync,
} from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import {
  clearManifests,
  filesFromMetafile,
  packagesForFiles,
  writeManifest,
} from "./bundledPackages.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const repoRoot = resolve(__dirname, "..");

// buildOnce is not in the SDK's package exports (the package is published, and
// it is not an authoring API), so the built file is imported by path. Nothing
// here rebuilds the SDK: it changes far less often than the app, so a stale
// build is refused instead of paid for on every run.
const SDK_DIR = join(repoRoot, "packages", "plugin-sdk");
const SDK_SOURCE_DIR = join(SDK_DIR, "src");
const SDK_BUILD_MODULE = join(SDK_DIR, "dist", "cli", "commands", "build.mjs");

// The type check loads and runs the typescript it resolves. A --root plugin is
// whatever folder the developer pointed at, so it is checked with the repo's
// compiler, never one from its own node_modules.
const BUILD_OPTIONS = {
  typecheck: true,
  minify: true,
  sourcemap: "linked",
  typescriptFrom: [repoRoot],
};

// Resolve the plugin roots to scan. Default is the in-workspace packages/plugins/
// tree only. --root <path> overrides to a single explicit root (~ and relative
// paths supported; resolution is relative to cwd).
const pluginsRoots = (() => {
  const argv = process.argv.slice(2);
  const flagIdx = argv.indexOf("--root");
  const next = flagIdx !== -1 ? argv[flagIdx + 1] : undefined;
  if (flagIdx !== -1 && next && !next.startsWith("--")) {
    const expanded = next.startsWith("~")
      ? join(process.env.HOME ?? "", next.slice(1))
      : next;
    return [resolve(process.cwd(), expanded)];
  }
  return [join(repoRoot, "packages", "plugins")];
})();

// Only the in-workspace plugins ship with the app, so only they record their
// bundled packages for THIRD_PARTY_LICENSES.txt. A --root build is a user's
// own plugin and must not touch the app's notice.
const recordBundledPackages =
  pluginsRoots.length === 1 &&
  pluginsRoots[0] === join(repoRoot, "packages", "plugins");

// For roots outside the workspace, plugins have no node_modules of their
// own. esbuild and the type check would fail to resolve
// `@lore-vcs/desktop-plugins-sdk` and other host-provided deps. Symlink
// <root>/node_modules to the host's node_modules so the upward walk lands
// there. Skip workspace-internal roots (the host's own node_modules is already
// on the resolution path).
function ensureExternalRootHasNodeModules(root) {
  if (root.startsWith(repoRoot)) return;
  if (!existsSync(root)) return;
  const linkPath = join(root, "node_modules");
  const target = join(repoRoot, "node_modules");
  try {
    if (existsSync(linkPath)) return;
  } catch {
    // fall through
  }
  try {
    symlinkSync(target, linkPath, "dir");
    console.log(
      `[build-plugins] symlinked ${relative(process.cwd(), linkPath)} -> ${target}`
    );
  } catch (e) {
    console.warn(
      `[build-plugins] could not symlink ${linkPath} -> ${target}: ${e.message}`
    );
  }
}

// Recursively find every package.json directly under a plugin folder.
// A "plugin" is any directory containing a package.json with a top-level
// `plugin` field (so we don't accidentally pick up node_modules, shared
// support packages, or other cruft).
function findPlugins(root) {
  const plugins = [];
  if (!existsSync(root)) {
    return plugins;
  }

  function walk(dir) {
    const entries = readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      if (entry.name === "node_modules" || entry.name === "dist") continue;

      const childPath = join(dir, entry.name);
      const pkgPath = join(childPath, "package.json");
      if (existsSync(pkgPath)) {
        if (hasPluginField(pkgPath)) {
          plugins.push(childPath);
        }
        // Don't descend into a package directory regardless of whether it
        // is a plugin — its own sub-packages are not separate plugins.
        continue;
      }
      walk(childPath);
    }
  }

  walk(root);
  return plugins;
}

// Reads package.json and returns true if it contains a top-level `plugin`
// field (object). Mirrors the same guard in pluginDiscovery.ts.
function hasPluginField(pkgJsonPath) {
  try {
    const raw = readFileSync(pkgJsonPath, "utf8");
    const parsed = JSON.parse(raw);
    return (
      parsed != null &&
      typeof parsed === "object" &&
      typeof parsed.plugin === "object" &&
      parsed.plugin !== null
    );
  } catch {
    return false;
  }
}

// Tests are skipped: they are not built, so editing one leaves dist/ current.
function newestSourceMtimeMs(dir) {
  let newest = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "__tests__") continue;
    const entryPath = join(dir, entry.name);
    const mtimeMs = entry.isDirectory()
      ? newestSourceMtimeMs(entryPath)
      : statSync(entryPath).mtimeMs;
    if (mtimeMs > newest) newest = mtimeMs;
  }
  return newest;
}

// A refusal whose message says what to do; the stack would only bury it.
class SdkBuildRefusal extends Error {}

async function loadBuildOnce() {
  if (!existsSync(SDK_BUILD_MODULE)) {
    throw new SdkBuildRefusal(
      `${relative(repoRoot, SDK_BUILD_MODULE)} not found. Run \`pnpm build:sdk\` first.`
    );
  }
  // tsdown cleans dist/ on every build, so the module's mtime is the build's.
  if (
    newestSourceMtimeMs(SDK_SOURCE_DIR) > statSync(SDK_BUILD_MODULE).mtimeMs
  ) {
    throw new SdkBuildRefusal(
      `${relative(repoRoot, SDK_SOURCE_DIR)} is newer than its build. Run \`pnpm build:sdk\` first.`
    );
  }
  const { buildOnce } = await import(pathToFileURL(SDK_BUILD_MODULE).href);
  return buildOnce;
}

// Every tier is an esbuild bundle, so the metafiles name every node_modules
// file that went into the plugin. Written only once buildOnce has succeeded:
// output is staged, so a later tier can still fail after a metafile arrives.
async function buildAndRecord(buildOnce, pluginDir) {
  if (!recordBundledPackages) {
    await buildOnce(pluginDir, BUILD_OPTIONS);
    return;
  }

  const bundledFiles = [];
  await buildOnce(pluginDir, {
    ...BUILD_OPTIONS,
    onMetafile: (metafile) => {
      bundledFiles.push(...filesFromMetafile(metafile, process.cwd()));
    },
  });

  const { name } = JSON.parse(
    readFileSync(join(pluginDir, "package.json"), "utf8")
  );
  writeManifest(
    repoRoot,
    `plugins/${name}`,
    packagesForFiles(bundledFiles, repoRoot)
  );
}

async function main() {
  // Drop manifests of plugins that no longer exist.
  if (recordBundledPackages) clearManifests(repoRoot, "plugins");

  for (const root of pluginsRoots) {
    ensureExternalRootHasNodeModules(root);
  }

  const plugins = [];
  for (const root of pluginsRoots) {
    const found = findPlugins(root);
    if (found.length > 0) {
      console.log(
        `[build-plugins] scanned ${root} (${found.length} plugin(s))`
      );
    } else if (existsSync(root)) {
      console.log(`[build-plugins] scanned ${root} (no plugins)`);
    }
    plugins.push(...found);
  }
  if (plugins.length === 0) {
    console.log(
      `[build-plugins] no plugins found under: ${pluginsRoots.join(", ")}`
    );
    return;
  }

  const buildOnce = await loadBuildOnce();
  for (const pluginDir of plugins) {
    await buildAndRecord(buildOnce, pluginDir);
  }

  console.log(`\n[build-plugins] built ${plugins.length} plugin(s)`);
}

// A CliCommandError is buildOnce's refusal, already worded for the author and
// with any diagnostics printed above it; a stack trace would only bury it.
main().catch((err) => {
  const isRefusal =
    err instanceof SdkBuildRefusal || err?.name === "CliCommandError";
  console.error("[build-plugins] failed:", isRefusal ? err.message : err);
  process.exit(1);
});
