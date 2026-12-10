// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Wire-format translation between the upstream visualizer bundle and
// the SDK repository surface. The bundle dispatches with PascalCase
// keys plus the snake_case `only_branch`; the SDK options are
// camelCase. All translators here are pure. Errors are encoded by
// returning an empty object so callers can decide policy.

export interface RevisionHistoryArgs {
  revision?: string;
  branch?: string;
  date?: number;
  // Upstream sends 2147483647 (older builds: `-1`) for "no limit". We
  // translate that to `undefined` so the adapter's ceilings own the policy of
  // what to ask the host for. Other values pass through unchanged.
  length?: number;
  onlyBranch?: boolean;
}

export interface BranchInfoArgs {
  branch?: string;
}

export interface BranchListArgs {
  local?: boolean;
  remote?: boolean;
}

// Read a string field from an unknown payload, accepting either
// PascalCase or camelCase. PascalCase wins — it's upstream's
// authoritative shape.
function readStringField(
  payload: Record<string, unknown>,
  pascal: string,
  camel: string
): string | undefined {
  const candidate = payload[pascal] ?? payload[camel];
  if (typeof candidate !== "string" || candidate.length === 0) {
    return undefined;
  }
  return candidate;
}

function readNumberField(
  payload: Record<string, unknown>,
  pascal: string,
  camel: string
): number | undefined {
  const candidate = payload[pascal] ?? payload[camel];
  return typeof candidate === "number" ? candidate : undefined;
}

function readBooleanField(
  payload: Record<string, unknown>,
  pascal: string,
  camel: string,
  snake?: string
): boolean | undefined {
  const candidate =
    payload[pascal] ?? payload[camel] ?? (snake ? payload[snake] : undefined);
  return typeof candidate === "boolean" ? candidate : undefined;
}

function asObject(payload: unknown): Record<string, unknown> | null {
  if (!payload || typeof payload !== "object") return null;
  return payload as Record<string, unknown>;
}

export function translateRevisionHistoryArgs(
  payload: unknown
): RevisionHistoryArgs {
  const obj = asObject(payload);
  if (!obj) return {};

  const result: RevisionHistoryArgs = {};
  const revision = readStringField(obj, "Revision", "revision");
  if (revision !== undefined) result.revision = revision;

  const branch = readStringField(obj, "Branch", "branch");
  if (branch !== undefined) result.branch = branch;

  const date = readNumberField(obj, "date", "date");
  if (date !== undefined) result.date = date;

  // Upstream's "no limit" values: leave length undefined so the adapter
  // applies its own ceiling.
  const rawLength = readNumberField(obj, "Length", "length");
  if (rawLength !== undefined && rawLength !== -1 && rawLength !== 2147483647) {
    result.length = rawLength;
  }

  const onlyBranch = readBooleanField(
    obj,
    "OnlyBranch",
    "onlyBranch",
    "only_branch"
  );
  if (onlyBranch !== undefined) result.onlyBranch = onlyBranch;

  return result;
}

export function translateBranchInfoArgs(payload: unknown): BranchInfoArgs {
  const obj = asObject(payload);
  if (!obj) return {};

  const branch = readStringField(obj, "Branch", "branch");
  if (branch !== undefined) return { branch };
  return {};
}

export function translateBranchListArgs(payload: unknown): BranchListArgs {
  const obj = asObject(payload);
  if (!obj) return {};

  const result: BranchListArgs = {};
  const local = readBooleanField(obj, "Local", "local");
  if (local !== undefined) result.local = local;
  const remote = readBooleanField(obj, "Remote", "remote");
  if (remote !== undefined) result.remote = remote;
  return result;
}

export interface AuthUserInfoArgs {
  userIds?: readonly string[];
}

export function translateAuthUserInfoArgs(payload: unknown): AuthUserInfoArgs {
  const obj = asObject(payload);
  if (!obj) return {};

  const candidate = obj.Ids ?? obj.userIds;
  if (!Array.isArray(candidate)) return {};
  const userIds = candidate.filter(
    (id): id is string => typeof id === "string"
  );
  if (userIds.length === 0) return {};
  return { userIds };
}

export interface RevisionInfoArgs {
  revision?: string;
  delta?: boolean;
  metadata?: boolean;
}

export function translateRevisionInfoArgs(payload: unknown): RevisionInfoArgs {
  const obj = asObject(payload);
  if (!obj) return {};

  const result: RevisionInfoArgs = {};
  const revision = readStringField(obj, "Revision", "revision");
  if (revision !== undefined) result.revision = revision;

  const delta = readBooleanField(obj, "Delta", "delta");
  if (delta !== undefined) result.delta = delta;

  const metadata = readBooleanField(obj, "Metadata", "metadata");
  if (metadata !== undefined) result.metadata = metadata;

  return result;
}

// Returns the branch id from an upstream REVISION_HISTORY payload if
// present and non-empty, else null. The revision-history handler uses it
// to choose between the branch-known and revision-only routing paths.
export function extractBranchIdFromRevisionHistoryPayload(
  payload: unknown
): string | null {
  const obj = asObject(payload);
  if (!obj) return null;
  const branch = readStringField(obj, "Branch", "branch");
  return branch ?? null;
}
