// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreBranchLocation } from "@lore-vcs/sdk/types/enums";
import { configureStore } from "@reduxjs/toolkit";
import { fireEvent, render } from "@testing-library/react";
import { Provider } from "react-redux";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { RevisionsGraphConnected } from "./RevisionsGraphConnected";
import {
  archivedBranchInfoReceived,
  loreBranchListEntry,
  visibleArchivedBranchesReceived,
} from "../../state/slices/branchesSlice";
import { loreRevisionHistoryBatch } from "../../state/slices/revisionsSlice";
import { rootReducer } from "../../state/store";
import { createBranchStateController } from "../../utils/graph/branchStateController";
import { GraphLayoutProviderConnected } from "../GraphLayoutProviderConnected/GraphLayoutProviderConnected";
import { BranchStateControllerContext } from "../GraphViewport/BranchStateControllerContext";

import type { IRevisionMetadata } from "../../state/actions/revisionHistory";
import type {
  LoreBranchListEntryEventData,
  LoreRevisionHistoryEntryEventData,
} from "@lore-vcs/sdk/types/events";

const makeStore = () => {
  const store = configureStore({ reducer: rootReducer });
  store.dispatch(
    loreBranchListEntry({
      id: "b1",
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
      entries: ["r1", "r2"].map((revision, index) => ({
        event: {
          revision,
          revisionNumber: index + 1,
          parent: [index === 0 ? "" : "r1", ""],
        } as unknown as LoreRevisionHistoryEntryEventData,
        metadata: {
          branch: "b1",
          timestamp: 1000 + index,
          "committed-by": "user-1",
        } as IRevisionMetadata,
        location: LoreBranchLocation.REMOTE,
      })),
    })
  );
  store.dispatch(
    archivedBranchInfoReceived({
      id: "b2",
      name: "archived-feature",
      category: "",
      latest: "",
      stack: [{ branch: "b1", revision: "r1" }],
      creator: "user-1",
      created: 1001,
      isCurrent: false,
      location: LoreBranchLocation.REMOTE,
      archived: true,
    } as unknown as LoreBranchListEntryEventData)
  );
  store.dispatch(visibleArchivedBranchesReceived({ branchIds: ["b2"] }));
  return store;
};

const renderGraph = (
  store: ReturnType<typeof makeStore>,
  onSwitchBranchRequest: (branchId: string) => void
) =>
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
              onSwitchBranchRequest={onSwitchBranchRequest}
            />
          </svg>
        </GraphLayoutProviderConnected>
      </BranchStateControllerContext.Provider>
    </Provider>
  );

const findLabelGroup = (container: HTMLElement, name: string) => {
  const text = Array.from(container.querySelectorAll("text")).find((el) =>
    el.textContent?.includes(name)
  );
  const group = text?.closest("g[style]");
  if (!group) throw new Error(`label for ${name} not found`);
  return group;
};

describe("RevisionsGraphConnected label double-click", () => {
  beforeAll(() => {
    Object.defineProperty(SVGElement.prototype, "getComputedTextLength", {
      value: () => 40,
      configurable: true,
    });
  });

  it("double-clicking a revealed archived branch's label requests a switch to it", () => {
    const onSwitchBranchRequest = vi.fn();
    const { container } = renderGraph(makeStore(), onSwitchBranchRequest);

    fireEvent.doubleClick(findLabelGroup(container, "archived-feature"), {
      button: 0,
    });

    expect(onSwitchBranchRequest).toHaveBeenCalledTimes(1);
    expect(onSwitchBranchRequest).toHaveBeenCalledWith("b2");
  });

  it("double-clicking the current branch's label does not request a switch", () => {
    const store = makeStore();
    store.dispatch(
      loreBranchListEntry({
        id: "b3",
        name: "current-feature",
        category: "",
        latest: "",
        stack: [{ branch: "b1", revision: "r1" }],
        creator: "user-1",
        created: 1002,
        isCurrent: true,
        location: LoreBranchLocation.REMOTE,
        archived: false,
      } as unknown as LoreBranchListEntryEventData)
    );
    const onSwitchBranchRequest = vi.fn();
    const { container } = renderGraph(store, onSwitchBranchRequest);

    fireEvent.doubleClick(findLabelGroup(container, "current-feature"), {
      button: 0,
    });

    expect(onSwitchBranchRequest).not.toHaveBeenCalled();
  });
});
