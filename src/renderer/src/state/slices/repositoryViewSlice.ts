// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// The switch dialog's own record of the view applied per repository
// (kind/name/rules). Persisted. The repository entry's activeViewRules, the
// view file Lore keeps, is the active view; this record only names it while
// its rules still match that file, and stands in when the file wasn't read.
// outOfViewPaths is the fallback when neither exists. The choice lives in
// chooseStartingRepositoryView.
//
// Keyed by hashed local repository path (hashRepositoryPath), the same key
// `repositories.list` itself uses — not repositoryId, which the backend
// shares across every local clone of the same repo. Keying by id would make
// applying a view in one clone silently apply its rules as the baseline in
// a different clone of the same repo too.

import { createSlice, type PayloadAction } from "@reduxjs/toolkit";

export type RepositoryViewKind = "whole" | "named" | "custom";

export interface RepositoryView {
  kind: RepositoryViewKind;
  // The view file's name, only when kind is "named".
  name: string | null;
  // Serialized pathspec rule lines, empty when kind is "whole".
  rules: string[];
}

export interface RepositoryViewState {
  byRepositoryPath: Record<string, RepositoryView | undefined>;
}

export const initialState: RepositoryViewState = {
  byRepositoryPath: Object.create(null),
};

const repositoryViewSlice = createSlice({
  name: "repositoryView",
  initialState,
  reducers: {
    // Object.create(null): the key is a path hash, not user-controlled
    // directly, but this follows the repo's blanket convention regardless.
    setRepositoryView: (
      state,
      action: PayloadAction<{ repositoryHash: string; view: RepositoryView }>
    ) => {
      const next: RepositoryViewState["byRepositoryPath"] = Object.assign(
        Object.create(null),
        state.byRepositoryPath,
        { [action.payload.repositoryHash]: action.payload.view }
      );
      state.byRepositoryPath = next;
    },
    clearRepositoryView: (state, action: PayloadAction<string>) => {
      const next: RepositoryViewState["byRepositoryPath"] = Object.assign(
        Object.create(null),
        state.byRepositoryPath
      );
      delete next[action.payload];
      state.byRepositoryPath = next;
    },
  },
});

export const { setRepositoryView, clearRepositoryView } =
  repositoryViewSlice.actions;

export default repositoryViewSlice.reducer;
