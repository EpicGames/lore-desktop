// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSelector, createSlice } from "@reduxjs/toolkit";

import type { RootState } from "../store";
import type { PayloadAction } from "@reduxjs/toolkit";
import type { LockWaitKind } from "@shared/loreLogRelevance";

export interface ILockWait {
  kind: LockWaitKind;
  since: number;
}

export interface ILongRunningOperation {
  loreCall: string;
  repositoryPath: string;
  startedAt: number;
  count?: number;
  lockWait?: ILockWait;
  // A backgroundProcesses row already stands for this read, so the toast
  // shows that row (with its elapsed time) instead of a second one.
  hasProgressRow?: boolean;
}

export interface ILongRunningOperationsState {
  // Keyed by commandId (runtime-controlled ulid).
  operations: Record<string, ILongRunningOperation>;
}

export const initialStateValue: ILongRunningOperationsState = {
  operations: Object.create(null),
};

const longRunningOperationsSlice = createSlice({
  name: "longRunningOperations",
  initialState: initialStateValue,
  reducers: {
    addLongRunningOperation: (
      state,
      action: PayloadAction<{
        commandId: string;
        operation: ILongRunningOperation;
      }>
    ) => {
      state.operations[action.payload.commandId] = action.payload.operation;
    },
    setLongRunningOperationCounts: (
      state,
      action: PayloadAction<Record<string, number>>
    ) => {
      for (const [commandId, count] of Object.entries(action.payload)) {
        const operation = state.operations[commandId];
        if (operation) operation.count = count;
      }
    },
    setLongRunningOperationLockWait: (
      state,
      action: PayloadAction<{ commandId: string; lockWait?: ILockWait }>
    ) => {
      const operation = state.operations[action.payload.commandId];
      if (!operation) return;
      if (action.payload.lockWait) {
        operation.lockWait = action.payload.lockWait;
      } else {
        delete operation.lockWait;
      }
    },
    removeLongRunningOperation: (state, action: PayloadAction<string>) => {
      delete state.operations[action.payload];
    },
  },
});

export const {
  addLongRunningOperation,
  setLongRunningOperationCounts,
  setLongRunningOperationLockWait,
  removeLongRunningOperation,
} = longRunningOperationsSlice.actions;

export default longRunningOperationsSlice.reducer;

// Streams whose entries are counted into the toast row.
export const COUNTED_LORE_CALLS = new Set(["revisionHistory", "branchList"]);

const NO_OPERATIONS: Record<string, ILongRunningOperation> = {};

// Tolerates a store without this slice: the toast is rendered against partial
// test stores that predate it.
const selectOperations = (
  state: Partial<Pick<RootState, "longRunningOperations">>
) => state.longRunningOperations?.operations ?? NO_OPERATIONS;

export interface ILockWaitingCommand extends ILockWait {
  commandId: string;
  loreCall: string;
  repositoryPath: string;
}

export const selectLockWaitingCommands = createSelector(
  [selectOperations],
  (operations): ILockWaitingCommand[] =>
    Object.entries(operations).flatMap(([commandId, operation]) =>
      operation.lockWait
        ? [
            {
              commandId,
              loreCall: operation.loreCall,
              repositoryPath: operation.repositoryPath,
              ...operation.lockWait,
            },
          ]
        : []
    )
);

export interface ILongRunningOperationRow {
  id: string;
  loreCall: string;
  repositoryPath: string;
  startedAt: number;
  count?: number;
}

// The app's own counted reads, plus anything parked on the shared-store lock,
// unless a backgroundProcesses row already shows the read. Repository and
// unknown locks are the banner's; doubling them here would show the same wait
// twice for operations that already have their own row.
const isToastVisible = (operation: ILongRunningOperation) =>
  !operation.hasProgressRow &&
  (COUNTED_LORE_CALLS.has(operation.loreCall) ||
    operation.lockWait?.kind === "shared-store");

// One row per kind and repository: Branch Explorer alone starts ~140
// revisionHistory walks per load.
export const selectLongRunningOperationRows = createSelector(
  [selectOperations],
  (operations): ILongRunningOperationRow[] => {
    const rows: Record<string, ILongRunningOperationRow> = Object.create(null);
    for (const operation of Object.values(operations)) {
      if (!isToastVisible(operation)) continue;
      const id = `${operation.loreCall}\u0000${operation.repositoryPath}`;
      const row = rows[id];
      if (!row) {
        rows[id] = {
          id,
          loreCall: operation.loreCall,
          repositoryPath: operation.repositoryPath,
          startedAt: operation.startedAt,
          count: operation.count,
        };
        continue;
      }
      row.startedAt = Math.min(row.startedAt, operation.startedAt);
      if (operation.count !== undefined) {
        row.count = (row.count ?? 0) + operation.count;
      }
    }
    return Object.values(rows).sort((a, b) => a.startedAt - b.startedAt);
  }
);
