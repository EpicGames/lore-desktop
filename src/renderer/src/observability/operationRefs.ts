// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { NOOP_OPERATION, type OperationHandle } from "./operation";

// Thunk args pass the serializable check, so they carry a string ref and the
// handle is looked up where it is used.

const MAX_REFS = 512;

let counter = 0;
// Null prototype so a ref like "__proto__" or "constructor" cannot hit Object.prototype.
let handlesByRef: Record<string, OperationHandle> = Object.create(null);
let refsByHandle = new WeakMap<OperationHandle, string>();

function prune(): void {
  const refs = Object.keys(handlesByRef);
  if (refs.length <= MAX_REFS) return;
  for (const ref of refs) {
    if (handlesByRef[ref].isDone()) delete handlesByRef[ref];
  }
  // Keys are insertion-ordered strings (not integer-like), so the first are the oldest.
  const live = Object.keys(handlesByRef);
  for (const ref of live.slice(0, live.length - MAX_REFS)) {
    delete handlesByRef[ref];
  }
}

export function toOperationRef(handle: OperationHandle): string {
  if (handle === NOOP_OPERATION) return "";
  const existing = refsByHandle.get(handle);
  if (existing !== undefined && existing in handlesByRef) return existing;
  counter += 1;
  const ref = `op-${counter}`;
  handlesByRef[ref] = handle;
  refsByHandle.set(handle, ref);
  prune();
  return ref;
}

export function fromOperationRef(ref: unknown): OperationHandle | undefined {
  if (typeof ref !== "string") return undefined;
  const handle = handlesByRef[ref];
  if (handle === undefined) return undefined;
  if (handle.isDone()) {
    delete handlesByRef[ref];
    return undefined;
  }
  return handle;
}

export function resetOperationRefsForTests(): void {
  counter = 0;
  handlesByRef = Object.create(null);
  refsByHandle = new WeakMap();
}
