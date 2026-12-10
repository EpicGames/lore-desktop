// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

export const OPERATION_KINDS = [
  "openRepository",
  "selectFile",
  "expandFolder",
  "switchBranch",
  "sync",
  "commit",
  "backgroundRefresh",
  "branchesList",
  "historyList",
  "branchExplorer",
] as const;
export type OperationKind = (typeof OPERATION_KINDS)[number];

export const OPERATION_TRIGGERS = [
  "user",
  "fsChange",
  "metaChange",
  "postWrite",
  "startup",
  "plugin",
  "timer",
] as const;
export type OperationTrigger = (typeof OPERATION_TRIGGERS)[number];

// Starter registry: adding a name means updating the docs data list and
// bumping its version.
export const STEP_NAMES = [
  "readFile",
  "listDirectory",
  "readViewRules",
  "parseDiff",
  "buildRows",
  "selectPersistable",
] as const;
export type StepName = (typeof STEP_NAMES)[number];

export const IPC_STEP_CHANNELS = [
  "loadRepositoryFile",
  "getRepositoryFs",
  "getActiveViewRules",
  "loadRepository",
  "normalizeRepositoryPath",
  "getPathBasename",
  "loadConflictBackup",
  "copyRepoFileToTemp",
  "removeTempFile",
  "loadTemporaryFile",
  "setRepositoryExcludedPaths",
] as const;
export type IpcStepChannel = (typeof IPC_STEP_CHANNELS)[number];

export const META_CHANGE_KINDS = [
  "config",
  "lock",
  "view",
  "identity",
  "other",
] as const;
export type MetaChangeKind = (typeof META_CHANGE_KINDS)[number];

export const OPERATION_OUTCOMES = [
  "ok",
  "error",
  "cancelled",
  "superseded",
  "abandoned",
] as const;
export type OperationOutcome = (typeof OPERATION_OUTCOMES)[number];

function guardFor<T extends string>(values: readonly T[]) {
  return (x: unknown): x is T =>
    typeof x === "string" && (values as readonly string[]).includes(x);
}

export const isOperationKind = guardFor(OPERATION_KINDS);
export const isOperationTrigger = guardFor(OPERATION_TRIGGERS);
export const isStepName = guardFor(STEP_NAMES);
export const isIpcStepChannel = guardFor(IPC_STEP_CHANNELS);
export const isMetaChangeKind = guardFor(META_CHANGE_KINDS);
