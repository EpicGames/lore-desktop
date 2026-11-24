// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import throttle from "lodash/throttle";

import { PlatformEventTag } from "../../../types/platformEvents";
import {
  branchInfoRequested,
  unlistedBranchResolveRequested,
} from "../../actions/branchList";
import { selectKnownBranchById } from "../../selectors/selectBranches";
import { selectCurrentBranchRevisionsLoaded } from "../../selectors/selectCurrentBranchRevisionsLoaded";
import { selectRevisionsById } from "../../selectors/selectRevisions";
import { revealArchivedBranches } from "../../slices/branchesSlice";
import { setFocusTarget, setPendingFocus } from "../../slices/revisionsSlice";
import { isLocalOnlyMode } from "../localOnlyBranchInfo";

import type { PlatformEventHandler } from "./types";
import type { PlatformEvent } from "../../../types/platformEvents";

const handleFocusRevisionImpl: PlatformEventHandler = (event, storeApi) => {
  const platformEvent = event as PlatformEvent;
  if (platformEvent.tagName !== PlatformEventTag.FOCUS_REVISION) return;

  const state = storeApi.getState();
  const currentBranchLoaded = selectCurrentBranchRevisionsLoaded(state);
  if (!currentBranchLoaded) {
    return;
  }

  const { branchId, revisionId } = platformEvent.data;
  if (!branchId || branchId.trim() === "") {
    console.warn("[FocusRevision] Invalid branchId: empty or whitespace");
    return;
  }
  if (!revisionId || revisionId.trim() === "") {
    console.warn("[FocusRevision] Invalid revisionId: empty or whitespace");
    return;
  }

  const revisionsById = selectRevisionsById(state);
  const revision = revisionsById[revisionId];

  if (revision) {
    storeApi.dispatch(setFocusTarget({ revisionId, branchId }));
  } else {
    storeApi.dispatch(setPendingFocus({ revisionId, branchId }));
  }

  if (isLocalOnlyMode(state)) {
    if (state.branchesSlice.archivedBranches[branchId]) {
      storeApi.dispatch(revealArchivedBranches({ branchIds: [branchId] }));
    } else if (!selectKnownBranchById(state, branchId)) {
      storeApi.dispatch(
        unlistedBranchResolveRequested({ branchId, source: "target" })
      );
    }
    return;
  }
  if (!selectKnownBranchById(state, branchId)) {
    storeApi.dispatch(branchInfoRequested(branchId));
  }
};

// Trailing so the newest request in a burst still lands: dropping it left the
// graph on the previous branch while the host had already moved on. One per
// store, so visualizer instances never share a window or a queued call.
export const createFocusRevisionHandler = () =>
  throttle<PlatformEventHandler>(handleFocusRevisionImpl, 150, {
    leading: true,
    trailing: true,
  });
