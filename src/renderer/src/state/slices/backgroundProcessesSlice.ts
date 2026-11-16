// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSlice } from "@reduxjs/toolkit";

import type { PayloadAction } from "@reduxjs/toolkit";
import type { SyncProgress } from "@renderer/utils/syncProgress";

export enum ProcessStatus {
  RUNNING = "running",
  SUCCESS = "success",
  FAILED = "failed",
}

export interface IBackgroundProcess {
  id: string;
  baseType: string;
  status: ProcessStatus;
  messageKey?: string;
  messageParams?: Record<string, string>;
  errorMessage?: string;
  // Phase and percentage of a long sync, absent for operations that report no
  // progress. Plain data only — the row is mirrored to the console over IPC.
  progress?: SyncProgress;
  // Every requestId this row stands for, `id` (the first one) included. See
  // addBackgroundProcess for why concurrent requests share a row.
  requestIds: string[];
}

export interface IInitialStateType {
  processes: IBackgroundProcess[];
  isExpanded: boolean;
}

// Not bound to the open repo: a repo switch must not drop a background clone's
// row, which keeps receiving progress.
const REPOSITORY_INDEPENDENT_TYPES = new Set(["lore/repositoryClone"]);

export const initialState: IInitialStateType = {
  processes: [],
  isExpanded: true,
};

const BackgroundProcessesSlice = createSlice({
  name: "backgroundProcessesSlice",
  initialState,
  reducers: {
    addBackgroundProcess: (
      state,
      action: PayloadAction<Omit<IBackgroundProcess, "requestIds">>
    ) => {
      const { id, baseType, status, errorMessage, progress, messageParams } =
        action.payload;
      if (state.processes.some((process) => process.requestIds.includes(id))) {
        return;
      }
      // Two components can dispatch the same thunk in one tick — the Branches
      // tab and the header's branch switcher both fetch the branch list on
      // mount — and rows are keyed per requestId, so the toast would stack two
      // identical rows for the whole fetch. Collapse them into one row per
      // (operation, status, error); distinct errors still get their own row.
      const collapseInto = state.processes.find(
        (process) =>
          // Collapsing assumes the duplicates are interchangeable. A row that
          // streams its own progress is not: two concurrent switches would
          // interleave their percentages into one bar.
          !progress &&
          !process.progress &&
          // A row that names its subject (clone of a given repo) is distinct.
          !messageParams &&
          !process.messageParams &&
          process.baseType === baseType &&
          process.status === status &&
          process.errorMessage === errorMessage
      );
      if (collapseInto) {
        collapseInto.requestIds.push(id);
        return;
      }
      state.processes.push({ ...action.payload, requestIds: [id] });
    },
    setBackgroundProcessProgress: (
      state,
      action: PayloadAction<{ id: string; progress: SyncProgress }>
    ) => {
      // Reported by requestId, which a collapsed row holds among several, and
      // which no row holds at all once the operation has settled.
      const target = state.processes.find((process) =>
        process.requestIds.includes(action.payload.id)
      );
      if (!target) return;
      target.progress = action.payload.progress;
    },
    removeBackgroundProcess: (state, action: PayloadAction<{ id: string }>) => {
      // A collapsed row outlives every request but the last, so a fast
      // duplicate settling first can't clear the row a slower one still needs.
      for (const process of state.processes) {
        if (process.requestIds.includes(action.payload.id)) {
          process.requestIds = process.requestIds.filter(
            (requestId) => requestId !== action.payload.id
          );
        }
      }
      state.processes = state.processes.filter(
        (process) => process.requestIds.length > 0
      );
    },
    setExpanded: (state, action: PayloadAction<boolean>) => {
      state.isExpanded = action.payload;
    },
    clearAllProcesses: (state) => {
      state.processes = state.processes.filter((process) =>
        REPOSITORY_INDEPENDENT_TYPES.has(process.baseType)
      );
      state.isExpanded = initialState.isExpanded;
    },
  },
});

export const {
  addBackgroundProcess,
  setBackgroundProcessProgress,
  removeBackgroundProcess,
  setExpanded,
  clearAllProcesses,
} = BackgroundProcessesSlice.actions;
export default BackgroundProcessesSlice.reducer;
