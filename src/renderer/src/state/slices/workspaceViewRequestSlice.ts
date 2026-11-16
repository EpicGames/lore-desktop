// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Host-wide opening seam for `workspace.requestView`. RepositoryViewModalConnected
// is otherwise instantiated with local open state in several places
// (ViewPillConnected, SyncButtonConnected, FilesTreeConnected) — none exist
// on every page, and a plugin can call the command from any page. This
// slice backs one globally-mounted instance instead.

import { createSlice } from "@reduxjs/toolkit";

import type { PayloadAction } from "@reduxjs/toolkit";

export interface WorkspaceViewRequest {
  // The requesting plugin's id — policy-grade, not proof-grade (same as
  // ctx.caller elsewhere), shown verbatim in the confirmation banner.
  pluginId: string;
  viewFile: string;
  // Local path, not the URC id — two clones share an id, so only path
  // distinguishes them. Always defined; workspace.ts rejects the command
  // otherwise.
  repositoryPath: string;
}

export interface WorkspaceViewRequestState {
  pending: WorkspaceViewRequest | null;
}

export const initialState: WorkspaceViewRequestState = {
  pending: null,
};

const workspaceViewRequestSlice = createSlice({
  name: "workspaceViewRequest",
  initialState,
  reducers: {
    requestWorkspaceView(state, action: PayloadAction<WorkspaceViewRequest>) {
      state.pending = action.payload;
    },
    clearWorkspaceViewRequest(state) {
      state.pending = null;
    },
  },
});

export const { requestWorkspaceView, clearWorkspaceViewRequest } =
  workspaceViewRequestSlice.actions;
export default workspaceViewRequestSlice.reducer;
