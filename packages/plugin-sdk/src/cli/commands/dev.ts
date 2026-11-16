// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// The `dev` command: build once, then re-run the whole build body per change
// batch instead of holding esbuild contexts — that inherits every
// refusal-before-write guarantee and re-discovers entry points (a new page, a
// first src/renderer.tsx) that a fixed-entry context would miss.

import { watch as fsWatch } from "node:fs";
import path from "node:path";

import { CliCommandError } from "../args";
import { isDirectory } from "../fsHelpers";
import { log, warn } from "../log";
import { expandHome } from "../target";
import { buildOnce } from "./build";

import type { DevCommandOptions } from "../args";
import type { BuildOnceOptions } from "./build";

export interface DevWatcher {
  close(): void;
}

// The slice of fs.watch dev uses, so a test can stand in a fake and fire
// changes by hand.
export type WatchFn = (
  target: string,
  options: { readonly recursive: boolean },
  onChange: (filename: string | null) => void
) => DevWatcher;

export interface DevDeps {
  readonly watch?: WatchFn;
  readonly debounceMs?: number;
}

export interface DevSession {
  rebuild(): Promise<void>;
  close(): void;
}

const DEFAULT_DEBOUNCE_MS = 150;

const defaultWatch: WatchFn = (target, options, onChange) => {
  const watcher = fsWatch(
    target,
    { recursive: options.recursive },
    (_event, filename) => {
      onChange(filename);
    }
  );

  // An unhandled FSWatcher "error" event is thrown, which would take the whole
  // session down over one watch registration the author can work without.
  watcher.on("error", (error: Error) => {
    warn(`watcher for ${target} failed: ${error.message}`);
  });

  return watcher;
};

const WATCHED_SUBDIRS = ["src", "resources", "vendor"] as const;

type WatchedSubdir = (typeof WATCHED_SUBDIRS)[number];

// The two root files are watched through the plugin directory and filtered by
// name instead of individually: editors that save atomically replace the
// inode, which silently kills a per-file watcher.
function isWatchedRootFile(filename: string | null): boolean {
  return filename === "package.json" || filename === "tsconfig.json";
}

function isWatchedSubdir(filename: string | null): filename is WatchedSubdir {
  return WATCHED_SUBDIRS.some((name) => name === filename);
}

// The shape the shell prints for a one-shot failure, so a failed rebuild reads
// the same; the diagnostics themselves — tsc-style lines, esbuild's own output
// — were already printed by the paths that threw.
function reportRebuildFailure(error: unknown): void {
  if (error instanceof CliCommandError) {
    console.error(`\n❌  ${error.message}\n`);
    return;
  }

  console.error(error);
}

export async function runDev(
  options: DevCommandOptions,
  deps: DevDeps = {}
): Promise<DevSession> {
  const pluginDir = path.resolve(process.cwd(), expandHome(options.dir));
  const watch = deps.watch ?? defaultWatch;
  const debounceMs = deps.debounceMs ?? DEFAULT_DEBOUNCE_MS;
  const buildOptions: BuildOnceOptions = {
    typecheck: options.typecheck,
    minify: false,
    sourcemap: "external",
  };

  // Deliberately uncaught: a fatal first build — not a directory, no manifest,
  // a type error — rejects runDev and reaches the shell exactly as `build`
  // does, leaving no watcher armed behind it.
  await buildOnce(pluginDir, buildOptions);

  let closed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let chain: Promise<void> = Promise.resolve();
  let busy = false;
  let queued = false;

  async function buildIteration(): Promise<void> {
    const started = performance.now();
    try {
      const id = await buildOnce(pluginDir, buildOptions);
      log(`rebuilt ${id} in ${Math.round(performance.now() - started)} ms`);
    } catch (error) {
      reportRebuildFailure(error);
      log("waiting for changes");
    }
  }

  // Iterations are serialised on one chain: concurrent esbuild runs would race
  // on dist/.
  function enqueue(): Promise<void> {
    chain = chain.then(async () => {
      if (closed) return;

      busy = true;
      try {
        // A change that landed mid-build collapses into one follow-up pass
        // instead of stacking a build per event.
        do {
          queued = false;
          await buildIteration();
        } while (queued && !closed);
      } finally {
        busy = false;
        queued = false;
      }
    });

    return chain;
  }

  function flush(): void {
    timer = undefined;
    if (closed) return;

    if (busy) {
      queued = true;
      return;
    }

    void enqueue();
  }

  function onChange(): void {
    if (closed) return;
    if (timer !== undefined) clearTimeout(timer);
    timer = setTimeout(flush, debounceMs);
  }

  // Keyed by name: the non-recursive root watcher is the only thing that sees
  // one of these appear, and it reports the name. Each appearance arms a fresh
  // watcher — fs.watch on a removed directory is dead for good.
  const subdirWatchers: Partial<Record<WatchedSubdir, DevWatcher>> = {};

  function armSubdir(name: WatchedSubdir): boolean {
    const dir = path.join(pluginDir, name);
    if (!isDirectory(dir) || subdirWatchers[name] !== undefined) return false;

    subdirWatchers[name] = watch(dir, { recursive: true }, () => {
      onChange();
    });

    return true;
  }

  function disarmSubdir(name: WatchedSubdir): boolean {
    const watcher = subdirWatchers[name];
    if (watcher === undefined) return false;

    watcher.close();
    delete subdirWatchers[name];

    return true;
  }

  // Armed before the subdirectories: if this watch throws, nothing has been
  // armed yet, so a runDev that rejects leaks no watcher.
  const rootWatcher = watch(pluginDir, { recursive: false }, (filename) => {
    if (closed) return;

    if (isWatchedRootFile(filename)) {
      onChange();
      return;
    }

    // Appearing and disappearing are both build changes: new contents to
    // bundle, or outputs that no longer have a source. A null filename names
    // nothing, so every watched directory is reconciled.
    const names =
      filename === null
        ? WATCHED_SUBDIRS
        : isWatchedSubdir(filename)
          ? [filename]
          : [];

    let changed = false;
    for (const name of names) {
      const reconciled = isDirectory(path.join(pluginDir, name))
        ? armSubdir(name)
        : disarmSubdir(name);
      changed = changed || reconciled;
    }

    if (changed) onChange();
  });

  for (const name of WATCHED_SUBDIRS) armSubdir(name);

  log(`watching ${pluginDir} — save a file to rebuild, Ctrl-C to stop`);
  // A bundle that throws at import still builds green here, so without this the
  // terminal gives no sign that the failure surfaces in the app instead.
  log(
    "Lore Desktop reloads a linked plugin when dist/ changes; load errors show on the plugin's row in Plugins."
  );

  return {
    rebuild: enqueue,
    close(): void {
      closed = true;
      if (timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
      }

      rootWatcher.close();
      for (const name of WATCHED_SUBDIRS) disarmSubdir(name);
    },
  };
}
