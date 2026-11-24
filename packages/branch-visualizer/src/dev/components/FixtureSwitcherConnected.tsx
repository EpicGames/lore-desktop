// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { themeVars } from "@epicgames/eds-react";
import { useCallback, useState } from "react";

import {
  branchListRequested,
  revisionInfoRequested,
} from "../../state/actions/branchList";
import { initStore } from "../../state/actions/initStore";
import { currentUserInfoRequested } from "../../state/actions/userInfo";
import { useAppDispatch, useAppSelector } from "../../state/hooks";
import { hideArchivedBranches } from "../../state/slices/branchesSlice";
import { DATE_AXIS_HEIGHT_PX } from "../../utils/graph/constants";
import {
  FIXTURES,
  getActiveFixtureId,
  setActiveFixtureId,
} from "../utils/fixtures/registry.js";

export const FixtureSwitcherConnected = () => {
  const dispatch = useAppDispatch();
  const [activeId, setActiveId] = useState(getActiveFixtureId());
  const revealedArchivedBranchIds = useAppSelector(
    (state) => state.branchesSlice.revealedArchivedBranchIds
  );
  const remoteBranchesEnabled = useAppSelector(
    (state) => state.revisionsSlice.remoteListExpected ?? true
  );

  const handleChange = useCallback(
    (event: React.ChangeEvent<HTMLSelectElement>) => {
      const nextId = event.target.value;
      setActiveFixtureId(nextId);
      setActiveId(nextId);

      // branchListRequested clears only branchesSlice.list, so a revealed id
      // from the previous fixture would dangle into the new one.
      if (revealedArchivedBranchIds.length > 0) {
        dispatch(
          hideArchivedBranches({ branchIds: revealedArchivedBranchIds })
        );
      }
      dispatch(initStore());
      dispatch(currentUserInfoRequested());
      dispatch(branchListRequested({ remoteBranchesEnabled }));
      dispatch(revisionInfoRequested({ isCurrentRevision: true }));
    },
    [dispatch, revealedArchivedBranchIds, remoteBranchesEnabled]
  );

  return (
    <div
      style={{
        position: "fixed",
        top: DATE_AXIS_HEIGHT_PX + 8,
        left: 16,
        zIndex: 10,
        padding: "4px 8px",
        backgroundColor: "rgba(0, 0, 0, 0.6)",
        borderRadius: 4,
        fontSize: "0.75rem",
        fontFamily: "monospace",
        color: "#aaa",
      }}
    >
      <label>
        Fixture:{" "}
        <select
          value={activeId}
          onChange={handleChange}
          style={{
            backgroundColor: themeVars.color.background.elevated.medium,
            color: themeVars.color.foreground.primary,
            border: "none",
            borderRadius: 4,
          }}
        >
          {FIXTURES.map((fixture) => (
            <option key={fixture.id} value={fixture.id}>
              {fixture.label}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
};
