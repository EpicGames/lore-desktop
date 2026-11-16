// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import fs from "fs";
import path from "path";

import log from "electron-log";
import { debounce } from "radash";

import type { FSWatcher } from "fs";

const DEFAULT_DEBOUNCE_MS = 400;

export interface DevPluginWatcherOptions {
  pluginId: string;
  // The plugin's realpath'd folder as stored in the registry row. Never a
  // renderer-supplied path: nothing here validates or resolves it.
  dir: string;
  onChange: () => void;
  debounceMs?: number;
  watch?: typeof fs.watch;
}

export interface DevPluginWatcherHandle {
  close(): void;
}

export function createDevPluginWatcher({
  pluginId,
  dir,
  onChange,
  debounceMs = DEFAULT_DEBOUNCE_MS,
  watch = fs.watch,
}: DevPluginWatcherOptions): DevPluginWatcherHandle {
  const distDir = path.join(dir, "dist");

  let closed = false;
  let distWatcher: FSWatcher | null = null;

  const debouncedChange = debounce({ delay: debounceMs }, onChange);

  // radash's cancel() only flips the debounce to pass-through — a later call
  // would invoke onChange synchronously — so every listener must drop events
  // once closed rather than relying on cancel().
  const markChange = () => {
    if (closed) return;
    debouncedChange();
  };

  const warnWatcherError = (err: Error) =>
    log.warn(`[plugins] dev watcher error for ${pluginId}: ${err.message}`);

  const armDistWatcher = () => {
    if (closed) return;

    distWatcher?.close();
    distWatcher = null;

    try {
      const watcher = watch(distDir, { recursive: true }, markChange);
      watcher.on("error", (err) => {
        warnWatcherError(err);
        // Drop the handle so the dir watcher's next `dist` event re-arms it.
        watcher.close();
        if (distWatcher === watcher) distWatcher = null;
      });
      distWatcher = watcher;
      log.debug(`[plugins] dev watcher armed on dist for ${pluginId}`);
    } catch {
      // No dist/ yet (first build hasn't run, or it was just rm -rf'd); the dir
      // watcher re-arms us when dist reappears.
      log.debug(`[plugins] dev watcher: no dist to watch yet for ${pluginId}`);
    }
  };

  // Watching the dir, not package.json: a file watch dies under atomic saves
  // (editors write a temp file and rename over it), and the dir watch is what
  // notices dist/ appearing after a first build. A missing dir throws on
  // purpose — unlike a missing dist/ it means the registry row is stale.
  const dirWatcher = watch(dir, { recursive: false }, (_event, fileName) => {
    if (closed) return;

    if (fileName === "package.json") {
      markChange();
      return;
    }
    if (fileName === "dist") {
      armDistWatcher();
      markChange();
    }
  });

  dirWatcher.on("error", warnWatcherError);

  log.debug(`[plugins] dev watcher armed for ${pluginId} at ${dir}`);

  if (fs.existsSync(distDir)) armDistWatcher();

  return {
    close: () => {
      if (closed) return;
      closed = true;
      debouncedChange.cancel();
      dirWatcher.close();
      distWatcher?.close();
      distWatcher = null;
      log.debug(`[plugins] dev watcher closed for ${pluginId}`);
    },
  };
}
