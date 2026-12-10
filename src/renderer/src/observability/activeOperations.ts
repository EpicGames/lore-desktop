// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type { OperationHandle } from "./operation";
import type { OperationKind } from "@shared/observabilityOperations";

let active: Partial<Record<OperationKind, OperationHandle>> = {};

export function setActiveOperation(
  kind: OperationKind,
  handle: OperationHandle | undefined
): void {
  if (handle === undefined) delete active[kind];
  else active[kind] = handle;
}

export function getActiveOperation(
  kind: OperationKind
): OperationHandle | undefined {
  const handle = active[kind];
  if (handle === undefined || !handle.isDone()) return handle;
  delete active[kind];
  return undefined;
}

export function replaceActiveOperation(
  kind: OperationKind,
  next: OperationHandle
): OperationHandle | undefined {
  const previous = getActiveOperation(kind);
  active[kind] = next;
  return previous === next ? undefined : previous;
}

export function resetActiveOperationsForTests(): void {
  active = {};
}
