// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreBranchLocation } from "@lore-vcs/sdk/types/enums";
import { configureStore } from "@reduxjs/toolkit";
import { act, render } from "@testing-library/react";
import { Provider } from "react-redux";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { RevisionsGraphConnected } from "./RevisionsGraphConnected";
import {
  loreBranchInfo,
  loreBranchListEntry,
} from "../../state/slices/branchesSlice";
import { loreRevisionHistoryBatch } from "../../state/slices/revisionsSlice";
import { rootReducer } from "../../state/store";
import { createBranchStateController } from "../../utils/graph/branchStateController";
import { GraphLayoutProviderConnected } from "../GraphLayoutProviderConnected/GraphLayoutProviderConnected";
import { BranchStateControllerContext } from "../GraphViewport/BranchStateControllerContext";

import type { IRevisionMetadata } from "../../state/actions/revisionHistory";
import type {
  LoreBranchInfoEventData,
  LoreBranchListEntryEventData,
  LoreRevisionHistoryEntryEventData,
} from "@lore-vcs/sdk/types/events";

const ZERO_BRANCH_ID = "0".repeat(32);
const ZERO_REVISION_ID = "0".repeat(64);

const makeRevisionEntry = (
  revision: string,
  parent: string,
  timestamp: number
) => ({
  event: {
    revision,
    revisionNumber: timestamp,
    parent: [parent, ZERO_REVISION_ID],
  } as unknown as LoreRevisionHistoryEntryEventData,
  metadata: {
    branch: "main-id",
    timestamp,
    "committed-by": "user-1",
  } as IRevisionMetadata,
  location: LoreBranchLocation.REMOTE,
});

const makeStore = () => {
  const store = configureStore({ reducer: rootReducer });
  store.dispatch(
    loreBranchListEntry({
      id: "main-id",
      name: "main",
      category: "",
      latest: "r2",
      stack: [],
      creator: "user-1",
      created: 1000,
      isCurrent: true,
      location: LoreBranchLocation.REMOTE,
      archived: false,
    } as unknown as LoreBranchListEntryEventData)
  );
  store.dispatch(
    loreRevisionHistoryBatch({
      entries: [
        makeRevisionEntry("r1", ZERO_REVISION_ID, 1),
        makeRevisionEntry("r2", "r1", 2),
      ],
    })
  );
  return store;
};

const renderGraph = (store: ReturnType<typeof makeStore>) =>
  render(
    <Provider store={store}>
      <BranchStateControllerContext.Provider
        value={createBranchStateController()}
      >
        <GraphLayoutProviderConnected>
          <svg>
            <RevisionsGraphConnected
              viewportDimensions={{ width: 800, height: 600 }}
              viewport={{ x: 400, y: 300, scale: 1 }}
              fitNodesInViewport={vi.fn()}
              setGraphBounds={vi.fn()}
              onMenuTrigger={() => null}
              onMenuStateChange={vi.fn()}
            />
          </svg>
        </GraphLayoutProviderConnected>
      </BranchStateControllerContext.Provider>
    </Provider>
  );

const hasLabel = (container: HTMLElement, name: string) =>
  Array.from(container.querySelectorAll("text")).some(
    (el) => el.textContent === name
  );

describe("RevisionsGraphConnected root branch label", () => {
  beforeAll(() => {
    Object.defineProperty(SVGElement.prototype, "getComputedTextLength", {
      value: () => 40,
      configurable: true,
    });
  });

  it("keeps main's label after a push refreshes its branch info with Lore's zero-hash parent", () => {
    const store = makeStore();
    const { container } = renderGraph(store);
    expect(hasLabel(container, "main")).toBe(true);

    act(() => {
      store.dispatch(
        loreBranchInfo({
          id: "main-id",
          name: "main",
          category: "",
          latest: "r3",
          latestRemote: "r3",
          parent: ZERO_BRANCH_ID,
          branchPoint: ZERO_REVISION_ID,
          creator: "user-1",
          created: 1000,
          stack: [],
          archived: false,
        } as LoreBranchInfoEventData)
      );
      store.dispatch(
        loreRevisionHistoryBatch({
          entries: [makeRevisionEntry("r3", "r2", 3)],
        })
      );
    });

    expect(hasLabel(container, "main")).toBe(true);
  });
});
