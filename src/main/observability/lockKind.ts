// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import * as path from "node:path";

import type { LockKind } from "./types";

const LOCK_PATH = /waiting for lock "([^"]+)"/i;

function normalise(p: string): string {
  const resolved = path.resolve(p);
  return process.platform === "win32" ? resolved.toLowerCase() : resolved;
}

function isInside(child: string, parent: string | undefined): boolean {
  if (!parent) return false;
  const rel = path.relative(normalise(parent), child);
  return (
    rel === "" ||
    (rel !== ".." && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel))
  );
}

// Only the classification leaves this function: the lock path names the
// user's repository and must never reach a record or a log.
export function lockKindFromMessage(
  message: string,
  repositoryRoot: string | undefined,
  sharedStorePath: string | undefined
): LockKind {
  const match = LOCK_PATH.exec(message);
  if (!match) return "unknown";
  const lockPath = normalise(match[1]);
  if (isInside(lockPath, repositoryRoot)) return "repository";
  if (isInside(lockPath, sharedStorePath)) return "sharedStore";
  return "unknown";
}
