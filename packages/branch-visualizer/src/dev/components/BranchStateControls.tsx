// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { Button } from "@epicgames/eds-react";
import { useCallback } from "react";

import { focusRevisionEventFor } from "./focusRevisionEventFor.js";
import { useAppDispatch, useAppSelector } from "../../state/hooks";
import { pulseBranch } from "../../state/slices/revisionsSlice";
import { correlationId } from "../../utils/correlationId";
import { getActiveFixture } from "../utils/fixtures/registry.js";
import { sendPlatformEvent } from "../utils/mockBridge";

const FOCUS_BRANCH_ID = "feature-a";
const ARCHIVED_FOCUS_BRANCH_ID = "feature-x";

export const BranchStateControls = () => {
  const dispatch = useAppDispatch();
  useAppSelector((state) => state.branchesSlice.list);
  const fixture = getActiveFixture();
  const canFocus = FOCUS_BRANCH_ID in fixture.branches;

  const handleFocus = useCallback(() => {
    sendPlatformEvent(
      correlationId(),
      focusRevisionEventFor(getActiveFixture(), FOCUS_BRANCH_ID)
    );
  }, []);

  const handleBranchFocus = useCallback(() => {
    sendPlatformEvent(
      correlationId(),
      focusRevisionEventFor(getActiveFixture(), FOCUS_BRANCH_ID, "")
    );
  }, []);

  const canFocusArchived =
    fixture.branches[ARCHIVED_FOCUS_BRANCH_ID]?.isArchived ?? false;

  const handleArchivedBranchFocus = useCallback(() => {
    sendPlatformEvent(
      correlationId(),
      focusRevisionEventFor(getActiveFixture(), ARCHIVED_FOCUS_BRANCH_ID, "")
    );
  }, []);

  const handlePulse = useCallback(() => {
    dispatch(pulseBranch(FOCUS_BRANCH_ID));
  }, [dispatch]);

  return (
    <>
      <Button disabled={!canFocus} onClick={handleFocus}>
        Focus {FOCUS_BRANCH_ID}
      </Button>
      <Button disabled={!canFocus} onClick={handleBranchFocus}>
        Focus branch {FOCUS_BRANCH_ID}
      </Button>
      <Button disabled={!canFocusArchived} onClick={handleArchivedBranchFocus}>
        Focus archived branch {ARCHIVED_FOCUS_BRANCH_ID}
      </Button>
      <Button disabled={!canFocus} onClick={handlePulse}>
        Pulse {FOCUS_BRANCH_ID}
      </Button>
    </>
  );
};
