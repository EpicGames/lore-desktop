// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { archivedBranchFixture } from "./archivedBranchFixture.js";
import { FIXTURES, setActiveFixtureId } from "./registry.js";
import {
  branchListRequested,
  revisionInfoRequested,
} from "../../../state/actions/branchList";
import { initStore } from "../../../state/actions/initStore";
import { getMissingParentRevisions } from "../../../state/actions/revisionHistory";
import { currentUserInfoRequested } from "../../../state/actions/userInfo";
import { selectBranches } from "../../../state/selectors/selectBranches";
import { selectMissingRevisions } from "../../../state/selectors/selectMissingRevisions";
import { selectRevisions } from "../../../state/selectors/selectRevisions";
import { selectCurrentUser } from "../../../state/selectors/selectUsers";
import {
  hideArchivedBranches,
  revealArchivedBranches,
} from "../../../state/slices/branchesSlice";
import { createStoreWithIpcProvider } from "../../../state/store";
import { buildGraphLayout } from "../../../utils/graph/graphLayout";
import { IpcProvider } from "../../state/ipcProvider";
import { mockTransport } from "../mockBridge";

describe("archivedBranchFixture", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    setActiveFixtureId(archivedBranchFixture.id);
  });

  afterEach(() => {
    setActiveFixtureId("default");
    mockTransport.disconnect();
    vi.useRealTimers();
  });

  it("the mock pipeline yields an archive icon for feature-x; revealing it moves feature-b from lane 2 to lane 3 with reuseLanes off and keeps the icon; hiding it again restores lane 2", () => {
    expect(
      FIXTURES.some((fixture) => fixture.id === archivedBranchFixture.id)
    ).toBe(true);
    const store = createStoreWithIpcProvider(new IpcProvider());
    store.dispatch(initStore());
    store.dispatch(currentUserInfoRequested());
    store.dispatch(branchListRequested());
    store.dispatch(revisionInfoRequested({ isCurrentRevision: true }));
    vi.runAllTimers();

    for (let round = 0; round < 5; round += 1) {
      const missing = selectMissingRevisions(store.getState());
      if (Object.keys(missing).length === 0) break;
      store.dispatch(getMissingParentRevisions(missing));
      vi.runAllTimers();
    }

    const layoutNow = () => {
      const state = store.getState();
      return buildGraphLayout(
        selectRevisions(state),
        selectBranches(state),
        selectCurrentUser(state),
        state.revisionsSlice.parentResolutionRevisions,
        undefined,
        state.branchesSlice.archivedBranches,
        state.branchesSlice.revealedArchivedBranchIds,
        null,
        null,
        { reuseLanes: false }
      );
    };

    const hidden = layoutNow();
    expect(hidden.archiveIcons.map((icon) => icon.branchIds)).toEqual([
      ["feature-x"],
    ]);
    expect(hidden.archiveIcons[0].branchPointRevisionId).toBe("m1");
    expect(hidden.branchLanes).toEqual({
      main: 0,
      "feature-a": 1,
      "feature-b": 2,
    });

    store.dispatch(revealArchivedBranches({ branchIds: ["feature-x"] }));
    vi.runAllTimers();
    const revealed = layoutNow();
    expect(revealed.branchLanes).toEqual({
      main: 0,
      "feature-a": 1,
      "feature-x": 2,
      "feature-b": 3,
    });
    expect(revealed.archiveIcons.map((icon) => icon.branchIds)).toEqual([
      ["feature-x"],
    ]);

    store.dispatch(hideArchivedBranches({ branchIds: ["feature-x"] }));
    vi.runAllTimers();
    expect(layoutNow().branchLanes).toEqual({
      main: 0,
      "feature-a": 1,
      "feature-b": 2,
    });
  });
});
