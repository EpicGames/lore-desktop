// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type { BranchesBucket, FilesBucket, RevisionsBucket } from "./types";

function isCount(n: number | undefined): n is number {
  return typeof n === "number" && Number.isFinite(n) && n >= 0;
}

export function filesBucket(n?: number): FilesBucket {
  if (!isCount(n)) return "unknown";
  if (n < 1_000) return "<1k";
  if (n < 10_000) return "1k-10k";
  if (n < 100_000) return "10k-100k";
  if (n < 1_000_000) return "100k-1M";
  return ">1M";
}

export function revisionsBucket(n?: number): RevisionsBucket {
  if (!isCount(n)) return "unknown";
  if (n < 1_000) return "<1k";
  if (n < 10_000) return "1k-10k";
  if (n < 100_000) return "10k-100k";
  return ">100k";
}

export function branchesBucket(n?: number): BranchesBucket {
  if (!isCount(n)) return "unknown";
  if (n < 10) return "<10";
  if (n < 100) return "10-100";
  if (n < 1_000) return "100-1k";
  return ">1k";
}
