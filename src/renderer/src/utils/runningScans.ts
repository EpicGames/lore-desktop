// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { hashRepositoryPath } from "./hashRepositoryPath";

// A new scan takes over the repository's scanCommandId and its result wins, so
// callers that must not discard a running scan start through here.
const running: Record<string, Promise<void>[]> = Object.create(null);
const startedCount: Record<string, number> = Object.create(null);

function markRunning(key: string): () => void {
  let release = () => {};
  const done = new Promise<void>((resolve) => {
    release = resolve;
  });
  (running[key] ??= []).push(done);
  return () => {
    release();
    const remaining = (running[key] ?? []).filter((p) => p !== done);
    if (remaining.length) running[key] = remaining;
    else delete running[key];
  };
}

export function trackRunningScan(repositoryPath: string): () => void {
  const key = hashRepositoryPath(repositoryPath);
  startedCount[key] = (startedCount[key] ?? 0) + 1;
  return markRunning(key);
}

// Grows on every scan start, so a caller can tell a scan ran even if it ended.
export function scansStartedCount(repositoryPath: string): number {
  return startedCount[hashRepositoryPath(repositoryPath)] ?? 0;
}

// Claims the slot in the same turn it finds it free, so waiters released by
// the same scan run one after another instead of both starting.
export async function startAfterRunningScans<T>(
  repositoryPath: string,
  start: () => T
): Promise<Awaited<T>> {
  const key = hashRepositoryPath(repositoryPath);
  while (running[key]) await Promise.all(running[key]);
  const end = markRunning(key);
  try {
    return await start();
  } finally {
    end();
  }
}

export function __resetRunningScansForTests() {
  for (const key of Object.keys(running)) delete running[key];
  for (const key of Object.keys(startedCount)) delete startedCount[key];
}
