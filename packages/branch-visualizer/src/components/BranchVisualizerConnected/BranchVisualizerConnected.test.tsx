// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

/**
 * @vitest-environment jsdom
 */
import { configureStore } from "@reduxjs/toolkit";
import { act, render } from "@testing-library/react";
import { Provider } from "react-redux";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { BranchVisualizerConnected } from "./BranchVisualizerConnected";
import { branchListRequested } from "../../state/actions/branchList";
import { initStore } from "../../state/actions/initStore";
import { setSelection } from "../../state/slices/revisionsSlice";
import { rootReducer } from "../../state/store";

import type { PropsWithChildren } from "react";

const received = vi.hoisted(() => ({
  provider: [] as Array<boolean | undefined>,
  debugButton: [] as Array<boolean | undefined>,
  backgroundClick: [] as Array<(() => void) | undefined>,
}));

vi.mock("@epicgames/eds-react", async () => ({
  ...(await import("../../utils/edsThemeVarsMock")),
}));

vi.mock("../GraphLayoutProviderConnected/GraphLayoutProviderConnected", () => ({
  GraphLayoutProviderConnected: ({
    children,
    reuseLanes,
  }: PropsWithChildren<{ reuseLanes?: boolean }>) => {
    received.provider.push(reuseLanes);
    return <>{children}</>;
  },
}));

vi.mock("../../debug/InternalDebugDumpButton", () => ({
  InternalDebugDumpButton: ({ reuseLanes }: { reuseLanes?: boolean }) => {
    received.debugButton.push(reuseLanes);
    return null;
  },
}));

vi.mock("../GraphViewport/GraphViewport", () => ({
  GraphViewport: ({
    onBackgroundClick,
  }: {
    onBackgroundClick?: () => void;
  }) => {
    received.backgroundClick.push(onBackgroundClick);
    return null;
  },
}));
vi.mock("../LoadingOverlay", () => ({ LoadingOverlay: () => null }));
vi.mock("../BranchLoadProgress", () => ({ BranchLoadProgress: () => null }));
vi.mock("../ContextMenu", () => ({ ContextMenu: () => null }));

const renderVisualizer = (reuseLanes?: boolean) =>
  render(
    <Provider store={configureStore({ reducer: rootReducer })}>
      <BranchVisualizerConnected reuseLanes={reuseLanes} />
    </Provider>
  );

describe("BranchVisualizerConnected reuseLanes", () => {
  beforeEach(() => {
    received.provider.length = 0;
    received.debugButton.length = 0;
  });

  it("hands reuseLanes to the layout provider and the debug dump", () => {
    renderVisualizer(true);

    expect(received.provider.at(-1)).toBe(true);
    expect(received.debugButton.at(-1)).toBe(true);
  });

  it("defaults reuseLanes to off", () => {
    renderVisualizer();

    expect(received.provider.at(-1)).toBe(false);
    expect(received.debugButton.at(-1)).toBe(false);
  });
});

describe("BranchVisualizerConnected background click", () => {
  const makeStore = () => configureStore({ reducer: rootReducer });

  const renderWithSelectionHandler = (store: ReturnType<typeof makeStore>) => {
    const onRevisionSelected = vi.fn();
    render(
      <Provider store={store}>
        <BranchVisualizerConnected onRevisionSelected={onRevisionSelected} />
      </Provider>
    );
    return onRevisionSelected;
  };

  const clickBackground = () =>
    act(() => {
      received.backgroundClick.at(-1)?.();
    });

  it("reports a cleared selection after a node selection and after a branch-only selection", () => {
    const store = makeStore();
    const onRevisionSelected = renderWithSelectionHandler(store);

    store.dispatch(setSelection({ branchId: "b1", revisionId: "r1" }));
    clickBackground();
    expect(onRevisionSelected).toHaveBeenLastCalledWith(null);
    expect(store.getState().revisionsSlice.selectedRevisionId).toBeNull();

    store.dispatch(setSelection({ branchId: "b1", revisionId: null }));
    clickBackground();
    expect(onRevisionSelected).toHaveBeenCalledTimes(2);
    expect(onRevisionSelected).toHaveBeenLastCalledWith(null);
    expect(store.getState().revisionsSlice.selectedBranchId).toBeNull();
  });

  it("reports nothing when no selection is active", () => {
    const store = makeStore();
    const onRevisionSelected = renderWithSelectionHandler(store);

    clickBackground();
    clickBackground();

    expect(onRevisionSelected).not.toHaveBeenCalled();
  });
});

describe("BranchVisualizerConnected remoteBranchesEnabled", () => {
  const renderWithRecorder = (mode?: boolean | "pending") => {
    const actions: Array<{ type: string; payload?: unknown }> = [];
    const store = configureStore({
      reducer: rootReducer,
      middleware: (getDefault) =>
        getDefault().concat(
          () => (next: (a: unknown) => unknown) => (action: unknown) => {
            actions.push(action as { type: string; payload?: unknown });
            return next(action);
          }
        ),
    });
    const view = render(
      <Provider store={store}>
        <BranchVisualizerConnected remoteBranchesEnabled={mode} />
      </Provider>
    );
    const rerender = (next?: boolean | "pending") =>
      view.rerender(
        <Provider store={store}>
          <BranchVisualizerConnected remoteBranchesEnabled={next} />
        </Provider>
      );
    const listRequests = () =>
      actions.filter((a) => a.type === branchListRequested.type);
    const count = (type: string) =>
      actions.filter((a) => a.type === type).length;
    return { rerender, listRequests, count };
  };

  it("requests both lists by default", () => {
    const { listRequests } = renderWithRecorder();
    expect(listRequests().map((a) => a.payload)).toEqual([
      { remoteBranchesEnabled: true },
    ]);
  });

  it("holds the list request while pending, sends it once settled, and latches the first value", () => {
    const { rerender, listRequests, count } = renderWithRecorder("pending");
    expect(listRequests()).toHaveLength(0);
    expect(count(initStore.type)).toBe(1);

    rerender(false);
    expect(listRequests().map((a) => a.payload)).toEqual([
      { remoteBranchesEnabled: false },
    ]);
    expect(count(initStore.type)).toBe(1);

    rerender(true);
    rerender("pending");
    expect(listRequests()).toHaveLength(1);
  });

  it("warns once when a different boolean arrives after the latch", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { rerender } = renderWithRecorder(false);
    rerender(true);
    rerender(true);
    rerender(false);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain(
      "remoteBranchesEnabled changed to true"
    );
    warn.mockRestore();
  });
});
