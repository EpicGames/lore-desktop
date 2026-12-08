// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

export const OBSERVABILITY_SCHEMA_VERSION = 1;

export type Lane =
  | "in-process"
  | "shared-worker"
  | "dedicated-worker"
  | "revision-history-worker"
  | "main-direct";
export type FilesBucket =
  | "<1k"
  | "1k-10k"
  | "10k-100k"
  | "100k-1M"
  | ">1M"
  | "unknown";
export type RevisionsBucket =
  | "<1k"
  | "1k-10k"
  | "10k-100k"
  | ">100k"
  | "unknown";
export type BranchesBucket = "<10" | "10-100" | "100-1k" | ">1k" | "unknown";
export type ViewScope = "full" | "partial" | "unknown";
export type SharedStoreUse = "yes" | "no" | "unknown";
export type CacheState = "cold" | "warm";
export type LockKind = "repository" | "sharedStore" | "unknown";

// All mark values are high-resolution epoch ms. Both processes take them in
// the same domain, performance.timeOrigin + performance.now(), and main clamps
// renderer marks to its own receive time.
export interface CommandMarks {
  enqueued?: number;
  requested?: number;
  received: number;
  dispatched?: number;
  firstEvent?: number;
  completed?: number;
  delivered?: number;
  handled?: number;
}

export interface CommandPhases {
  queueMs?: number;
  ipcMs?: number;
  policyMs?: number;
  dialogMs?: number;
  loreMs?: number;
  deliveryMs?: number;
  handlingMs?: number;
}

export interface WritePhase {
  name: string;
  durationMs: number;
}

export interface LockHolderCandidate {
  kind: "command" | "storeHandle" | "treeHandle" | "cancelledCall";
  command: string;
  lane: Lane;
  ageMs: number;
}

export interface CommandRecord {
  kind: "command";
  schemaVersion: 1;
  // ISO, from Date.now()
  timestamp: string;
  commandId: string;
  correlationId: string;
  operationId: null;
  command: string;
  lane: Lane;
  marks: CommandMarks;
  phases: CommandPhases;
  writePhases: WritePhase[];
  lockWaitWarned?: { atMs: number; lockKind: LockKind };
  lockHolderCandidates?: LockHolderCandidate[];
  eventCount: number;
  inFlightAtDispatch: number;
  files: FilesBucket;
  revisions: RevisionsBucket;
  branches: BranchesBucket;
  viewScope: ViewScope;
  sharedStore: SharedStoreUse;
  cache: CacheState;
  status: number;
  errorCode?: string;
  cancelled: boolean;
  refused?: boolean;
}

export interface PhaseStats {
  p50: number;
  p95: number;
  max: number;
}

export interface RevisionHistoryBurstRecord {
  kind: "revisionHistoryBurst";
  schemaVersion: 1;
  timestamp: string;
  count: number;
  peakConcurrency: number;
  durationMs: number;
  phases: Partial<Record<keyof CommandPhases, PhaseStats>>;
  files: FilesBucket;
  revisions: RevisionsBucket;
  branches: BranchesBucket;
  errors: number;
  cancelled: number;
}

export interface JournalDropRecord {
  kind: "journalDrop";
  schemaVersion: 1;
  timestamp: string;
  dropped: number;
}

export type ObservabilityRecord =
  | CommandRecord
  | RevisionHistoryBurstRecord
  | JournalDropRecord;

export interface JournalSink {
  append(entry: object): void;
}
