// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSlice, isAnyOf } from "@reduxjs/toolkit";

import { loreRepositoryClone } from "../actions/loreRepositoryClone";

export interface InFlightClone {
  repositoryName: string;
  repositoryUrl: string;
  serverUrl: string;
  localPath: string;
}

export interface ICloneState {
  // Keyed by the clone thunk's requestId. Session-only: never persisted, so a
  // clone interrupted by quitting the app leaves no phantom row behind.
  inFlight: Record<string, InFlightClone>;
}

export const initialState: ICloneState = {
  inFlight: {},
};

const cloneSlice = createSlice({
  name: "cloneSlice",
  initialState,
  reducers: {},
  extraReducers(builder) {
    builder.addCase(loreRepositoryClone.pending, (state, action) => {
      const { repositoryName, repositoryUrl, serverUrl, localPath } =
        action.meta.arg;
      state.inFlight[action.meta.requestId] = {
        repositoryName:
          repositoryName ?? localPath.split(/[\\/]/).at(-1) ?? localPath,
        repositoryUrl,
        serverUrl,
        localPath,
      };
    });
    builder.addMatcher(
      isAnyOf(loreRepositoryClone.fulfilled, loreRepositoryClone.rejected),
      (state, action) => {
        delete state.inFlight[action.meta.requestId];
      }
    );
  },
});

export default cloneSlice.reducer;
