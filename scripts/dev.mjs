// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Dev entry: run a one-shot `node scripts/build-plugins.mjs` to
// completion, then spawn `electron-vite dev <forwarded args>` under a
// single process so a single Ctrl-C tears it down cleanly. Plugins are
// built once up front (never watched) so dist/ is in place before
// electron-vite probes for plugin manifests during plugin-discovery.
//
// Forwards every CLI arg to electron-vite verbatim so existing
// invocations like `pnpm dev -- /path/to/repository` continue to work
// unchanged. The plugin build takes no positional args; it always
// scans packages/plugins/ from this script's parent directory (or the
// --plugin-root override).

// [SPIKE] Raise libuv's async worker pool size so koffi's async FFI
// (used by @lore-vcs/sdk) can run more LORE calls in parallel.
// Set in the launcher process so spawned electron + plugin-builder
// children inherit it from the OS env before any Node startup work.
process.env.UV_THREADPOOL_SIZE = process.env.UV_THREADPOOL_SIZE ?? "16";

// [SPIKE] Match the per-plugin lore.send concurrency cap to the wider
// UV pool. Default in loreDispatcher.ts is 4 (matched koffi's old
// thread budget); with the 16-thread pool above we can absorb more
// in-flight FFI calls without exhausting it. Mitigates the
// missing-parent-backfill queue saturation seen on dense repos.
process.env.LORE_CONCURRENCY_PER_PLUGIN =
  process.env.LORE_CONCURRENCY_PER_PLUGIN ?? "16";

import { spawn } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { splitDevLauncherEnv } from "./lib/devLauncherEnv.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const repoRoot = resolve(__dirname, "..");

// The plugin build runs third-party plugin code and must not see the Lore API
// key; only electron-vite (and through it Electron main) receives it.
const { pluginBuildEnv, electronViteEnv } = splitDevLauncherEnv(process.env);

// Args after the script name go to electron-vite. pnpm's `--` already
// stripped, so process.argv looks like:
//   [node, scripts/dev.mjs, /path/to/repository, ...other args]
//
// Two flags are intercepted before forwarding:
//   --plugin-root <path>   Where build-plugins scans. Defaults to
//                          packages/plugins/. Use `lore-plugin build` for
//                          plugins installed outside the workspace.
const rawArgs = process.argv.slice(2);
let pluginRoot = null;
const forwardedArgs = [];
for (let i = 0; i < rawArgs.length; i++) {
  if (rawArgs[i] === "--plugin-root" && rawArgs[i + 1]) {
    pluginRoot = rawArgs[i + 1];
    i++;
    continue;
  }
  forwardedArgs.push(rawArgs[i]);
}

const children = [];

function startChild(label, command, args, opts = {}) {
  const child = spawn(command, args, {
    cwd: repoRoot,
    stdio: ["ignore", "inherit", "inherit"],
    ...opts,
  });
  child.on("exit", (code, signal) => {
    if (shuttingDown) return;
    console.log(
      `[dev] ${label} exited unexpectedly (code=${code ?? "null"} signal=${signal ?? "null"}); shutting down siblings`
    );
    shutdown();
  });
  children.push({ label, child });
  return child;
}

let shuttingDown = false;

async function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  // Send SIGTERM to all running children. Each script wires its own
  // SIGINT/SIGTERM cleanup; we just need to signal them.
  for (const { label, child } of children) {
    if (child.exitCode === null && child.signalCode === null) {
      console.log(`[dev] sending SIGTERM to ${label}`);
      child.kill("SIGTERM");
    }
  }
  // Wait up to 5s for graceful exits, then SIGKILL stragglers.
  const deadline = Date.now() + 5000;
  while (
    children.some(
      ({ child }) => child.exitCode === null && child.signalCode === null
    ) &&
    Date.now() < deadline
  ) {
    await new Promise((r) => setTimeout(r, 100));
  }
  for (const { label, child } of children) {
    if (child.exitCode === null && child.signalCode === null) {
      console.warn(`[dev] ${label} did not exit on SIGTERM; SIGKILL`);
      child.kill("SIGKILL");
    }
  }
  process.exit(0);
}

process.once("SIGINT", () => {
  console.log("\n[dev] SIGINT received");
  void shutdown();
});
process.once("SIGTERM", () => {
  console.log("\n[dev] SIGTERM received");
  void shutdown();
});

// One-shot plugin build: populate dist/ BEFORE electron-vite probes
// for plugin manifests during plugin-discovery scan. Plugins are not
// watched — edits require re-running `pnpm dev` (or `pnpm build:plugins`).
function buildPluginsOnce() {
  return new Promise((resolveBuild, rejectBuild) => {
    const child = spawn(
      process.execPath,
      [
        resolve(__dirname, "build-plugins.mjs"),
        ...(pluginRoot ? ["--root", pluginRoot] : []),
      ],
      {
        cwd: repoRoot,
        env: pluginBuildEnv,
        stdio: ["ignore", "inherit", "inherit"],
      }
    );
    child.on("exit", (code, signal) => {
      if (signal) {
        rejectBuild(new Error(`build-plugins terminated by signal ${signal}`));
        return;
      }
      if (code !== 0) {
        rejectBuild(new Error(`build-plugins exited with code ${code}`));
        return;
      }
      resolveBuild();
    });
    child.on("error", rejectBuild);
  });
}

// electron-vite dev: serves the renderer + spawns the electron app.
// Invoke the package's JS entry directly under the current node
// binary instead of node_modules/.bin/electron-vite. The .bin shim
// is a POSIX shell script on Windows and can't be spawned without
// `shell: true` (or platform-specific .cmd resolution); going
// through node sidesteps both.
function startElectronVite() {
  const electronViteEntry = resolve(
    repoRoot,
    "node_modules",
    "electron-vite",
    "bin",
    "electron-vite.js"
  );
  startChild(
    "electron-vite",
    process.execPath,
    [electronViteEntry, "dev", ...forwardedArgs],
    { env: electronViteEnv }
  );
}

buildPluginsOnce()
  .then(() => {
    if (shuttingDown) return;
    startElectronVite();
  })
  .catch((err) => {
    if (shuttingDown) return;
    console.error("[dev] plugin build failed; not starting electron-vite");
    console.error(err.message ?? err);
    process.exit(1);
  });
