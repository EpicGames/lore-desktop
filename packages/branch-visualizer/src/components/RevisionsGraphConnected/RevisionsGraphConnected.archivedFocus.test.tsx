// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreBranchLocation } from "@lore-vcs/sdk/types/enums";
import { configureStore } from "@reduxjs/toolkit";
import { act, fireEvent, render } from "@testing-library/react";
import { Provider } from "react-redux";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { RevisionsGraphConnected } from "./RevisionsGraphConnected";
import { loreBranchListEnd } from "../../state/actions/branchList";
import {
  archivedBranchInfoReceived,
  loreBranchListEntry,
  viewedBranchChanged,
} from "../../state/slices/branchesSlice";
import {
  clearSelectedRevision,
  focusRequested,
  loreRevisionHistoryBatch,
  revisionsForBranchLoaded,
} from "../../state/slices/revisionsSlice";
import { rootReducer } from "../../state/store";
import { createBranchStateController } from "../../utils/graph/branchStateController";
import { GraphLayoutProviderConnected } from "../GraphLayoutProviderConnected/GraphLayoutProviderConnected";
import { BranchStateControllerContext } from "../GraphViewport/BranchStateControllerContext";

import type { IRevisionMetadata } from "../../state/actions/revisionHistory";
import type { RootState } from "../../state/store";
import type {
  LoreBranchListEntryEventData,
  LoreRevisionHistoryEntryEventData,
} from "@lore-vcs/sdk/types/events";
import type { Store } from "@reduxjs/toolkit";

const branch = (
  overrides: Partial<LoreBranchListEntryEventData>
): LoreBranchListEntryEventData =>
  ({
    category: "",
    latest: "",
    stack: [],
    creator: "user-1",
    created: 1000,
    isCurrent: false,
    location: LoreBranchLocation.REMOTE,
    archived: false,
    ...overrides,
  }) as unknown as LoreBranchListEntryEventData;

const revision = (id: string, n: number, parent: string, branchId: string) => ({
  event: {
    revision: id,
    revisionNumber: n,
    parent: [parent, ""],
  } as unknown as LoreRevisionHistoryEntryEventData,
  metadata: {
    branch: branchId,
    timestamp: 1000 + n,
    "committed-by": "user-1",
  } as IRevisionMetadata,
  location: LoreBranchLocation.REMOTE,
});

const makeStore = () => {
  const store: Store<RootState> = configureStore({ reducer: rootReducer });
  store.dispatch(
    loreBranchListEntry(
      branch({ id: "b1", name: "main", latest: "r2", isCurrent: true })
    )
  );
  store.dispatch(
    loreBranchListEntry(
      branch({
        id: "b3",
        name: "feature",
        latest: "r3",
        stack: [{ branch: "b1", revision: "r1" }],
        created: 1002,
      })
    )
  );
  store.dispatch(
    loreRevisionHistoryBatch({
      entries: [
        revision("r1", 1, "", "b1"),
        revision("r2", 2, "r1", "b1"),
        revision("r3", 3, "r1", "b3"),
      ],
    })
  );
  for (const branchId of ["b1", "b3"]) {
    store.dispatch(
      revisionsForBranchLoaded({
        location: LoreBranchLocation.REMOTE,
        branchId,
      })
    );
  }
  for (const location of [
    LoreBranchLocation.LOCAL,
    LoreBranchLocation.REMOTE,
  ]) {
    store.dispatch(loreBranchListEnd({ location } as never));
  }
  store.dispatch(
    archivedBranchInfoReceived(
      branch({
        id: "b2",
        name: "archived-feature",
        stack: [{ branch: "b1", revision: "r1" }],
        created: 1001,
        archived: true,
      })
    )
  );
  return store;
};

const renderGraph = (
  store: Store<RootState>,
  onSwitchBranchRequest = vi.fn(),
  {
    switchOnly = false,
    translateViewport = vi.fn(),
    scale = 1,
  }: {
    switchOnly?: boolean;
    translateViewport?: (dy: number) => void;
    scale?: number;
  } = {}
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
              viewport={{ x: 400, y: 300, scale }}
              fitNodesInViewport={vi.fn()}
              translateViewport={translateViewport}
              setGraphBounds={vi.fn()}
              onMenuTrigger={() => null}
              onMenuStateChange={vi.fn()}
              onBranchLabelClick={switchOnly ? undefined : vi.fn()}
              onSwitchBranchRequest={onSwitchBranchRequest}
            />
          </svg>
        </GraphLayoutProviderConnected>
      </BranchStateControllerContext.Provider>
    </Provider>
  );

const focus = (
  store: Store<RootState>,
  branchId: string,
  revisionId: string | null = null
) =>
  act(() => {
    store.dispatch(viewedBranchChanged(branchId));
    store.dispatch(focusRequested({ branchId, revisionId }));
  });

const labelText = (container: HTMLElement, name: string) => {
  const texts = Array.from(container.querySelectorAll("text"));
  return (
    texts.find((el) => el.textContent === name) ??
    texts.find((el) => el.textContent?.includes(name))
  );
};

const hasLabel = (container: HTMLElement, name: string) =>
  labelText(container, name) !== undefined;

const clickLabel = (container: HTMLElement, name: string) => {
  const target = labelText(container, name)?.parentElement?.querySelector(
    ":scope > rect"
  );
  if (!target) throw new Error(`label for ${name} not found`);
  fireEvent.click(target, { button: 0 });
  return target;
};

const viewed = (store: Store<RootState>) =>
  store.getState().branchesSlice.viewedBranchId;

const clickIcon = (container: HTMLElement) => {
  const icon = container.querySelector("[data-archive-icon]");
  if (!icon) throw new Error("archive icon not found");
  fireEvent.click(icon, { button: 0 });
};

describe("RevisionsGraphConnected focus reveals a hidden archived branch", () => {
  beforeAll(() => {
    Object.defineProperty(SVGElement.prototype, "getComputedTextLength", {
      value: () => 40,
      configurable: true,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("draws a hidden archived branch only after a focus on it, without adding it to the sticky list", () => {
    const store = makeStore();
    const { container } = renderGraph(store);
    expect(hasLabel(container, "archived-feature")).toBe(false);

    focus(store, "b2");

    expect(hasLabel(container, "archived-feature")).toBe(true);
    expect(store.getState().branchesSlice.revealedArchivedBranchIds).toEqual(
      []
    );
  });

  it("an archived branch with no revisions of its own is selected through its label", () => {
    const store = makeStore();
    renderGraph(store);

    focus(store, "b2");

    expect(store.getState().revisionsSlice.selectedBranchId).toBe("b2");
  });

  it("hides it again in the update that makes another branch viewed", () => {
    const store = makeStore();
    const { container } = renderGraph(store);
    focus(store, "b2");

    focus(store, "b3");

    expect(hasLabel(container, "archived-feature")).toBe(false);
  });

  it("keeps it revealed when the same branch is focused again", () => {
    const store = makeStore();
    const { container } = renderGraph(store);
    focus(store, "b2");

    focus(store, "b2");

    expect(hasLabel(container, "archived-feature")).toBe(true);
  });

  it("keeps it revealed after a background click clears the selection", () => {
    const store = makeStore();
    const { container } = renderGraph(store);
    focus(store, "b2");

    act(() => {
      store.dispatch(clearSelectedRevision());
    });

    expect(hasLabel(container, "archived-feature")).toBe(true);
  });

  it("hides it at once when a node on another branch is clicked", () => {
    const store = makeStore();
    const { container } = renderGraph(store);
    focus(store, "b2");

    fireEvent.click(container.querySelectorAll(".node-interactive")[0], {
      button: 0,
    });

    expect(hasLabel(container, "archived-feature")).toBe(false);
    expect(viewed(store)).not.toBe("b2");
  });

  it("keeps the label in place before the double-click window closes and hides it after", () => {
    vi.useFakeTimers();
    const store = makeStore();
    const { container } = renderGraph(store);
    focus(store, "b2");

    clickLabel(container, "feature");
    act(() => {
      vi.advanceTimersByTime(399);
    });
    expect(hasLabel(container, "archived-feature")).toBe(true);

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(hasLabel(container, "archived-feature")).toBe(false);
    expect(viewed(store)).toBe("b3");
  });

  it("a double-click on another branch's label still reaches onSwitchBranchRequest because the label did not move", () => {
    vi.useFakeTimers();
    const store = makeStore();
    const onSwitch = vi.fn();
    const { container } = renderGraph(store, onSwitch);
    focus(store, "b2");

    const target = clickLabel(container, "feature");
    fireEvent.click(target, { button: 0, detail: 2 });
    fireEvent.doubleClick(target, { button: 0 });

    expect(onSwitch).toHaveBeenCalledWith("b3");
  });

  it("a focus arriving inside the window wins and the pending move does nothing", () => {
    vi.useFakeTimers();
    const store = makeStore();
    const { container } = renderGraph(store);
    focus(store, "b2");
    clickLabel(container, "feature");

    focus(store, "b2");
    act(() => {
      vi.advanceTimersByTime(1000);
    });

    expect(viewed(store)).toBe("b2");
    expect(hasLabel(container, "archived-feature")).toBe(true);
  });

  it("moves the viewed branch at once on a label click when nothing is temporarily revealed", () => {
    const store = makeStore();
    const { container } = renderGraph(store);

    clickLabel(container, "feature");

    expect(viewed(store)).toBe("b3");
  });

  it("the icon shows a temporarily revealed branch as revealed and the first click hides it at once", () => {
    const store = makeStore();
    const { container } = renderGraph(store);
    focus(store, "b2");

    clickIcon(container);

    expect(hasLabel(container, "archived-feature")).toBe(false);
    expect(viewed(store)).toBeNull();
    expect(store.getState().branchesSlice.revealedArchivedBranchIds).toEqual(
      []
    );
  });

  it("an icon reveal is sticky and survives focuses on other branches", () => {
    const store = makeStore();
    const { container } = renderGraph(store);
    clickIcon(container);
    expect(hasLabel(container, "archived-feature")).toBe(true);

    focus(store, "b2");
    focus(store, "b3");

    expect(hasLabel(container, "archived-feature")).toBe(true);
    expect(store.getState().branchesSlice.revealedArchivedBranchIds).toEqual([
      "b2",
    ]);
  });

  it("switch-only label click moves the viewed branch after 400 ms and a double-click still switches", () => {
    vi.useFakeTimers();
    const store = makeStore();
    const onSwitch = vi.fn();
    const { container } = renderGraph(store, onSwitch, { switchOnly: true });
    focus(store, "b2");

    const target = clickLabel(container, "feature");
    act(() => {
      vi.advanceTimersByTime(399);
    });
    expect(hasLabel(container, "archived-feature")).toBe(true);
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(hasLabel(container, "archived-feature")).toBe(false);
    expect(viewed(store)).toBe("b3");

    focus(store, "b2");
    fireEvent.click(target, { button: 0, detail: 1 });
    fireEvent.click(target, { button: 0, detail: 2 });
    fireEvent.doubleClick(target, { button: 0 });
    expect(onSwitch).toHaveBeenCalledWith("b3");
  });

  describe("anchoring the clicked element when the temporary lane hides", () => {
    const translateOf = (el: Element | null | undefined) => {
      const match = /translate\(([-\d.]+)px,\s*([-\d.]+)px\)/.exec(
        (el as HTMLElement | null)?.style.transform ?? ""
      );
      if (!match) throw new Error("no translate on element");
      return { x: Number(match[1]), y: Number(match[2]) };
    };
    const laneY = (container: HTMLElement, branchId: string) =>
      translateOf(container.querySelector(`g[data-branch-id="${branchId}"]`)).y;
    const nodeX = (container: HTMLElement, index: number) =>
      translateOf(
        container
          .querySelectorAll(".node-interactive")
          [index].querySelector(".pos")
      ).x;
    const clickNode = (container: HTMLElement, index: number) =>
      fireEvent.click(container.querySelectorAll(".node-interactive")[index], {
        button: 0,
      });

    it("a node click below the lane keeps the node at the same x and shifts the viewport by the lane change", () => {
      const store = makeStore();
      const translate = vi.fn();
      const { container } = renderGraph(store, vi.fn(), {
        translateViewport: translate,
      });
      focus(store, "b2");
      const x0 = nodeX(container, 2);
      const y0 = laneY(container, "b3");

      clickNode(container, 2);

      const y1 = laneY(container, "b3");
      expect(y0 - y1).toBeGreaterThan(0);
      expect(nodeX(container, 2)).toBe(x0);
      expect(translate).toHaveBeenCalledTimes(1);
      expect(translate).toHaveBeenCalledWith(y0 - y1);
      expect(store.getState().branchesSlice.layoutAnchorNodeId).toBe("r3");
    });

    it("at a zoom other than 1 the viewport shift is the lane change times the scale and keeps the node's screen y", () => {
      const scale = 0.5;
      const viewportY = 300;
      const store = makeStore();
      const translate = vi.fn();
      const { container } = renderGraph(store, vi.fn(), {
        translateViewport: translate,
        scale,
      });
      focus(store, "b2");
      const y0 = laneY(container, "b3");

      clickNode(container, 2);

      const y1 = laneY(container, "b3");
      const dy = (y0 - y1) * scale;
      expect(translate).toHaveBeenCalledTimes(1);
      expect(translate).toHaveBeenCalledWith(dy);
      expect(y1 * scale + viewportY + dy).toBe(y0 * scale + viewportY);
    });

    it("a node click above the lane keeps x and does not translate", () => {
      const store = makeStore();
      const translate = vi.fn();
      const { container } = renderGraph(store, vi.fn(), {
        translateViewport: translate,
      });
      focus(store, "b2");
      const x0 = nodeX(container, 0);

      clickNode(container, 0);

      expect(nodeX(container, 0)).toBe(x0);
      expect(translate).not.toHaveBeenCalled();
    });

    it("a label click anchors and translates when its delayed move fires", () => {
      vi.useFakeTimers();
      const store = makeStore();
      const translate = vi.fn();
      const { container } = renderGraph(store, vi.fn(), {
        translateViewport: translate,
      });
      focus(store, "b2");
      const y0 = laneY(container, "b3");

      clickLabel(container, "feature");
      expect(translate).not.toHaveBeenCalled();
      expect(store.getState().branchesSlice.layoutAnchorNodeId).toBeNull();
      act(() => {
        vi.advanceTimersByTime(400);
      });

      const y1 = laneY(container, "b3");
      expect(translate).toHaveBeenCalledTimes(1);
      expect(translate).toHaveBeenCalledWith(y0 - y1);
      expect(store.getState().branchesSlice.layoutAnchorNodeId).not.toBeNull();
    });

    it("an editor focus that hides the lane neither anchors nor translates", () => {
      const store = makeStore();
      const translate = vi.fn();
      renderGraph(store, vi.fn(), { translateViewport: translate });
      focus(store, "b2");

      focus(store, "b3");

      expect(translate).not.toHaveBeenCalled();
      expect(store.getState().branchesSlice.layoutAnchorNodeId).toBeNull();
    });

    it("a click that hides nothing leaves the anchor and the viewport alone", () => {
      const store = makeStore();
      const translate = vi.fn();
      const { container } = renderGraph(store, vi.fn(), {
        translateViewport: translate,
      });

      clickNode(container, 2);

      expect(translate).not.toHaveBeenCalled();
      expect(store.getState().branchesSlice.layoutAnchorNodeId).toBeNull();
    });

    it("a focus arriving inside the label window leaves no stale shift", () => {
      vi.useFakeTimers();
      const store = makeStore();
      const translate = vi.fn();
      const { container } = renderGraph(store, vi.fn(), {
        translateViewport: translate,
      });
      focus(store, "b2");
      clickLabel(container, "feature");

      focus(store, "b2");
      act(() => {
        vi.advanceTimersByTime(1000);
      });

      expect(translate).not.toHaveBeenCalled();
    });
  });
});
