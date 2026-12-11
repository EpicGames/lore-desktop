// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSelector, createSlice } from "@reduxjs/toolkit";
import { isProgressRowCommand } from "@renderer/utils/loreProgressRowCommands";

import type { RootState } from "../store";
import type { PayloadAction } from "@reduxjs/toolkit";
import type { InFlightCommand } from "@shared/inFlightCommands";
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
  // Main's latest summary of commands past the reveal threshold.
  inFlight: InFlightCommand[];
}

export const initialStateValue: ILongRunningOperationsState = {
  operations: Object.create(null),
  inFlight: [],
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
    setInFlightCommands: (state, action: PayloadAction<InFlightCommand[]>) => {
      state.inFlight = action.payload;
    },
    removeInFlightCommand: (state, action: PayloadAction<string>) => {
      state.inFlight = state.inFlight.filter(
        (command) => command.commandId !== action.payload
      );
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
  setInFlightCommands,
  removeInFlightCommand,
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

export interface IActivityRows {
  // Oldest first.
  user: InFlightCommand[];
  background: InFlightCommand[];
}

// Reads and progress rows that already have a toast row of their own are left
// out, so the same command is never listed twice.
const hasOwnRow = (
  command: InFlightCommand,
  operations: Record<string, ILongRunningOperation>
) => {
  if (COUNTED_LORE_CALLS.has(command.command)) return true;
  if (isProgressRowCommand(command.commandId)) return true;
  const operation = Object.hasOwn(operations, command.commandId)
    ? operations[command.commandId]
    : undefined;
  return (
    !!operation &&
    (operation.hasProgressRow || operation.lockWait?.kind === "shared-store")
  );
};

const NO_IN_FLIGHT: InFlightCommand[] = [];

export const selectInFlightCommands = (
  state: Partial<Pick<RootState, "longRunningOperations">>
) => state.longRunningOperations?.inFlight ?? NO_IN_FLIGHT;

export const selectActivityRows = createSelector(
  [selectInFlightCommands, selectOperations],
  (inFlight, operations): IActivityRows => {
    const rows: IActivityRows = { user: [], background: [] };
    for (const command of inFlight) {
      if (hasOwnRow(command, operations)) continue;
      rows[command.trigger].push(command);
    }
    return rows;
  }
);
