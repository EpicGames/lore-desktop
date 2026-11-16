// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Standalone Lore SDK revision-history concurrency probe. Bypasses Redux, the
// branch-explorer host adapter, IPC and the utilityProcess worker: it calls the
// raw SDK `revisionHistory().asyncIter()` directly so we can attribute the
// observed "fetches come back in one clump / long serial tail" to the SDK/native
// engine itself rather than the layers above it.
//
// Usage:
//   node scripts/sdkRevisionHistoryBench.mjs [repoPath] [maxBranches] [length]
//   UV_THREADPOOL_SIZE=16 node scripts/sdkRevisionHistoryBench.mjs <repo> 50 100
//
// A call's first streamed event marks when it actually started executing;
// everything before it is queue wait. Peak overlap of [first event, complete]
// windows is the real execution concurrency. Vary UV_THREADPOOL_SIZE: koffi runs
// each native call on a libuv worker for its whole duration, so it tracks that.

import { lore } from "@lore-vcs/sdk";
import { LoreEventTag } from "@lore-vcs/sdk/types/enums";

const repoPath = process.argv[2] || process.cwd();
const maxBranches = Number(process.argv[3] || "0"); // 0 = all
const length = Number(process.argv[4] || "100");

lore.logConfigure({
  file: false,
  level: 3, // WARN — keep the SDK quiet on stdout
  categories: 0,
  fileMaxCount: 0,
  fileMaxSize: 0,
  fileRolling: false,
});

const globalArgs = { repositoryPath: repoPath };
const now = () => performance.now();

async function drain(iterable) {
  let entries = 0;
  let status = 0;
  let firstEventAt;
  for await (const event of iterable) {
    firstEventAt ??= now();
    if (event.tag === LoreEventTag.REVISION_HISTORY_ENTRY) entries += 1;
    else if (event.tag === LoreEventTag.COMPLETE) status = event.data.status;
  }
  return { entries, status, firstEventAt: firstEventAt ?? now() };
}

function peakOverlap(intervals) {
  const points = [];
  for (const [start, end] of intervals) {
    points.push([start, 1], [end, -1]);
  }
  // Ends sort before starts at the same instant so back-to-back runs on one
  // worker don't count as overlapping.
  points.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let active = 0;
  let peak = 0;
  for (const [, delta] of points) {
    active += delta;
    if (active > peak) peak = active;
  }
  return peak;
}

async function listBranches() {
  const ids = [];
  const it = lore.branchList(globalArgs, {}).asyncIter();
  for await (const event of it) {
    if (event.tag === LoreEventTag.BRANCH_LIST_ENTRY) {
      const d = event.data;
      ids.push({ id: d.id, location: d.location });
    }
  }
  return ids;
}

async function main() {
  console.log(
    `repo=${repoPath}\nUV_THREADPOOL_SIZE=${process.env.UV_THREADPOOL_SIZE ?? "(default 4)"} length=${length}`
  );

  const branches = await listBranches();
  const targets = maxBranches > 0 ? branches.slice(0, maxBranches) : branches;
  console.log(
    `branches discovered=${branches.length}, firing=${targets.length} concurrent revisionHistory calls\n`
  );
  if (targets.length === 0) {
    console.log("No branches; nothing to fetch.");
    return;
  }

  let issued = 0;
  let peakIssued = 0;
  const records = [];
  const t0 = now();

  await Promise.all(
    targets.map(async (b) => {
      const startedAt = now();
      issued += 1;
      if (issued > peakIssued) peakIssued = issued;
      let result = { entries: 0, status: -1, firstEventAt: startedAt };
      try {
        result = await drain(
          lore
            .revisionHistory(globalArgs, {
              branch: b.id,
              length,
              onlyBranch: false,
            })
            .asyncIter()
        );
      } catch (err) {
        result = {
          entries: 0,
          status: -1,
          firstEventAt: now(),
          error: String(err),
        };
      }
      issued -= 1;
      const endedAt = now();
      records.push({
        id: b.id,
        startMs: startedAt - t0,
        firstMs: result.firstEventAt - t0,
        endMs: endedAt - t0,
        entries: result.entries,
        status: result.status,
      });
    })
  );

  const wall = Math.round(now() - t0);
  records.sort((a, b) => a.endMs - b.endMs);

  const percentiles = (values) => {
    const sorted = [...values].sort((a, b) => a - b);
    const at = (p) =>
      Math.round(
        sorted[
          Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))
        ]
      );
    return `p50=${at(50)}ms p90=${at(90)}ms max=${at(100)}ms`;
  };
  const queueWaits = records.map((r) => r.firstMs - r.startMs);
  const execTimes = records.map((r) => r.endMs - r.firstMs);
  const peakExecuting = peakOverlap(records.map((r) => [r.firstMs, r.endMs]));

  console.log("completion order (by end time):");
  for (const r of records) {
    const cols = [
      `first=${String(Math.round(r.firstMs)).padStart(7)}ms`,
      `end=${String(Math.round(r.endMs)).padStart(7)}ms`,
      `exec=${String(Math.round(r.endMs - r.firstMs)).padStart(6)}ms`,
      `entries=${String(r.entries).padStart(4)}`,
      `status=${r.status}`,
    ];
    console.log(`  ${cols.join("  ")}  ${r.id}`);
  }

  console.log("\n--- summary ---");
  console.log(`calls=${records.length}`);
  console.log(`wall clock=${wall}ms`);
  console.log(`peak issued (awaiting in JS)=${peakIssued}`);
  console.log(
    `peak executing (first event → complete overlap)=${peakExecuting}`
  );
  console.log(`queue wait ${percentiles(queueWaits)}`);
  console.log(`exec time  ${percentiles(execTimes)}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
