// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// The out-of-view file card's "Add to view" quick action. Widens the view
// by one path via addPathToViewRules, matching what manually ticking that
// folder in the switch dialog would do. Skips the dialog's local-changes/
// dry-run pre-flight — that only covers folders a view would DROP, which
// widening never does. It doesn't cover Lore's broader refusal though:
// revisionSync refuses outright while anything is staged (confirmed via
// repro, not just "any local modification" — an unstaged edit elsewhere
// doesn't trip it), so the unforced sync below can still fail for a reason
// this pre-flight was never meant to catch.

import { createAsyncThunk } from "@reduxjs/toolkit";
import {
  lastLoadedRepositoryActiveViewRulesSelector,
  lastLoadedRepositoryOutOfViewPathsSelector,
} from "@renderer/state/selectors/lastLoadedRepositorySelector";
import { lastLoadedRepositoryStagingCountSelector } from "@renderer/state/selectors/lastLoadedRepositoryStagingCountSelector";
import { repositoryViewSelector } from "@renderer/state/selectors/repositoryViewSelector";
import { addAlertBanner } from "@renderer/state/slices/alertBannersSlice";
import i18n from "@renderer/utils/i18n";
import {
  addPathToViewRules,
  chooseStartingRepositoryView,
} from "@renderer/utils/repositoryViewRules";
import { getErrorMessage } from "@shared/loreErrors";
import { ulid } from "ulid";

import { applyRepositoryView } from "./applyRepositoryView";

import type { RootState } from "../store";

export interface AddRepositoryViewPathRequest {
  repositoryPath: string;
  repositoryId: string;
  path: string;
}

export interface AddRepositoryViewPathResult {
  // True when addPathToViewRules' tri-state model couldn't represent the
  // view's rules; the caller should open the switch dialog instead.
  unrepresentable: boolean;
}

export const addRepositoryViewPath = createAsyncThunk<
  AddRepositoryViewPathResult,
  AddRepositoryViewPathRequest,
  { state: RootState }
>(
  "lore/addRepositoryViewPath",
  async ({ repositoryPath, repositoryId, path }, { dispatch, getState }) => {
    const state = getState();

    // Mirrors confirmAndSyncToRevision's guard: catch the known staged-state
    // refusal up front with its existing friendly message, skipping the
    // round-trip to Lore (any other refusal reason still falls through to
    // the raw-text banner below).
    if (lastLoadedRepositoryStagingCountSelector(state).staged > 0) {
      dispatch(
        addAlertBanner({
          id: ulid(),
          status: "warning",
          message: i18n.t("revisions.toast.stagedSyncBlocked"),
        })
      );
      throw new Error("Add to view blocked: repository has staged changes");
    }

    const outOfViewPaths = lastLoadedRepositoryOutOfViewPathsSelector(state);
    // Same starting view as the switch dialog's baseline.
    const currentView = chooseStartingRepositoryView(
      repositoryViewSelector(state, repositoryPath),
      lastLoadedRepositoryActiveViewRulesSelector(state),
      outOfViewPaths
    );

    const rules = addPathToViewRules(currentView, outOfViewPaths, path);
    if (rules === null) {
      return { unrepresentable: true };
    }

    try {
      await dispatch(
        applyRepositoryView({
          repositoryPath,
          repositoryId,
          view: { kind: "custom", name: null, rules },
          // Otherwise the caller re-enables Add-to-view while the row
          // still reads as out of view.
          awaitRefreshScan: true,
        })
      ).unwrap();
    } catch (error) {
      // Mirrors RepositoryViewModalConnected's own fallback: surface Lore's
      // raw refusal text instead of a generic message that would hide why.
      const reason = getErrorMessage(error);
      dispatch(
        addAlertBanner({
          id: ulid(),
          status: "critical",
          message: reason
            ? i18n.t("filesTree.outOfView.addToViewErrorWithReason", {
                message: reason,
              })
            : i18n.t("filesTree.outOfView.addToViewError"),
        })
      );
      throw error;
    }

    return { unrepresentable: false };
  }
);
