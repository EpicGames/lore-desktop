// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { spawn, spawnSync } from "node:child_process";

import log from "electron-log";

function killProcess(child: Electron.UtilityProcess, reason: string): void {
  try {
    child.kill();
  } catch (err) {
    log.warn(`treeKill: kill() threw (${reason})`, { pid: child.pid, err });
  }
}

// Descendants of `rootPid`, deepest first, from one snapshot of the process
// table. lorelib spawns helpers on POSIX (it links fork/execvp/posix_spawnp), and
// kill() signals only the utilityProcess, so without this a helper outlives the
// cancel. Deepest first means a child is never re-parented away mid-walk.
export function collectDescendants(
  rootPid: number,
  psOutput: string
): number[] {
  const childrenByParent: Record<number, number[]> = Object.create(null);
  for (const line of psOutput.split("\n")) {
    const [pid, ppid] = line.trim().split(/\s+/).map(Number);
    if (!Number.isInteger(pid) || !Number.isInteger(ppid)) continue;
    (childrenByParent[ppid] ??= []).push(pid);
  }

  const ordered: number[] = [];
  const seen = new Set<number>([rootPid]);
  const walk = (pid: number) => {
    for (const kid of childrenByParent[pid] ?? []) {
      // A cycle is impossible in a real tree, but a torn snapshot can imply one.
      if (seen.has(kid)) continue;
      seen.add(kid);
      walk(kid);
      ordered.push(kid);
    }
  };
  walk(rootPid);
  return ordered;
}

function killDescendants(rootPid: number): void {
  const ps = spawnSync("ps", ["-A", "-o", "pid=,ppid="], { encoding: "utf8" });
  if (ps.error || ps.status !== 0 || !ps.stdout) {
    log.warn("treeKill: could not read the process table; killing pid only", {
      rootPid,
      err: ps.error,
    });
    return;
  }
  for (const pid of collectDescendants(rootPid, ps.stdout)) {
    // Guard against signalling init or ourselves if the snapshot is malformed.
    if (pid <= 1 || pid === process.pid) continue;
    try {
      process.kill(pid, "SIGKILL");
    } catch (err) {
      // Already gone is the common case, not a failure.
      const code = (err as NodeJS.ErrnoException).code;
      if (code !== "ESRCH") {
        log.warn("treeKill: failed to kill a descendant", { pid, err });
      }
    }
  }
}

// Kill a utilityProcess and anything it spawned. Windows uses `taskkill /T`, one
// OS-level call that reaps the tree by pid; POSIX has no equivalent
// (utilityProcess.fork takes no `detached`, so kill(-pid) isn't available) and
// walks descendants instead. Both are best-effort: a helper spawned after the
// snapshot can still escape.
export function treeKill(child: Electron.UtilityProcess): void {
  const pid = child.pid;
  if (process.platform === "win32" && pid) {
    try {
      const killer = spawn("taskkill", ["/pid", String(pid), "/T", "/F"], {
        stdio: "ignore",
      });
      // A taskkill that fails to launch reports async, not by throwing;
      // unlistened that's an unhandled error mid-shutdown.
      killer.on("error", (err) => {
        log.warn(
          "treeKill: taskkill failed to launch, falling back to kill()",
          { pid, err }
        );
        killProcess(child, "taskkill spawn error");
      });
      return;
    } catch (err) {
      log.warn("treeKill: taskkill spawn threw, falling back to kill()", {
        pid,
        err,
      });
    }
  }
  // Descendants first: killing the worker would re-parent them to init. Skipped
  // on Windows, which reaches here only when taskkill itself failed — `ps`
  // doesn't exist there, so the walk would just fail noisily.
  if (pid && process.platform !== "win32") killDescendants(pid);
  killProcess(child, "direct");
}
