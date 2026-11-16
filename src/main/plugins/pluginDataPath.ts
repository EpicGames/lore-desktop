// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { lstatSync, realpathSync } from "fs";
import path from "path";

// Folder under userData that holds every plugin's private data directory.
// Never inside the plugin folder: a packaged plugin lives in the signed app
// bundle (writing there breaks the signature and is wiped by an update), and
// a dev/bundled plugin in dev lives in the working tree, where the repository
// watcher reacts to every write. Under userData the data also survives app
// updates and uninstall, so a reinstall finds it again.
export const PLUGIN_DATA_DIR = "plugin-data";

// One directory per plugin id, directly under `root`.
//
// encodeURIComponent is injective and encodes every separator the filesystem
// would act on ("/" → %2F, "\" → %5C), so distinct ids cannot collide and an
// id cannot grow a path of its own: "@lore/branch-explorer" becomes
// "%40lore%2Fbranch-explorer". Ids reaching here are already validated by the
// manifest parser; the containment check is defence in depth and rejects
// rather than clamps — a "." or ".." style result resolves to the root or
// above it and fails the direct-child test.
export function resolvePluginDataPath(root: string, pluginId: string): string {
  const resolvedRoot = path.resolve(root);
  const encodedId = encodeURIComponent(pluginId);
  const dataPath = path.resolve(resolvedRoot, encodedId);

  if (
    path.dirname(dataPath) !== resolvedRoot ||
    path.basename(dataPath) !== encodedId
  ) {
    throw new Error(
      `plugin data path for "${pluginId}" is not a direct child of ${resolvedRoot}`
    );
  }

  return dataPath;
}

// Run after the leaf is created: mkdirSync({ recursive: true }) accepts a
// symlink already planted there. Refuses a link or non-directory leaf, and a
// leaf whose real location is not this plugin's own entry under the real root
// — rejected, never clamped or deleted. realpath.native on both sides, as in
// pluginProtocol, so macOS's /var -> /private/var is not an escape. An absent
// leaf after a successful mkdir means it was removed in between: refused too.
// Residual TOCTOU: a same-user process can still swap the leaf after this check.
export function assertOwnPluginDataDir(root: string, dataPath: string): void {
  let stats;
  try {
    stats = lstatSync(dataPath);
  } catch (e) {
    throw new Error(
      `plugin data path ${dataPath} is not usable (${(e as Error).message}); refusing to use it`
    );
  }
  if (stats.isSymbolicLink() || !stats.isDirectory()) {
    throw new Error(
      `plugin data path ${dataPath} is not a plain directory; refusing to use it`
    );
  }

  const realRoot = realpathSync.native(root);
  const realLeaf = realpathSync.native(dataPath);
  if (realLeaf !== path.join(realRoot, path.basename(dataPath))) {
    throw new Error(
      `plugin data path ${dataPath} resolves to ${realLeaf}, not a direct child of ${realRoot}; refusing to use it`
    );
  }
}
