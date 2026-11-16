// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { configureStore } from "@reduxjs/toolkit";
import workspaceViewRequestReducer, {
  clearWorkspaceViewRequest,
  requestWorkspaceView,
} from "@renderer/state/slices/workspaceViewRequestSlice";
import { render } from "@testing-library/react";
import { act } from "react";
import { Provider } from "react-redux";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { WorkspaceViewRequestModalConnected } from "../WorkspaceViewRequestModalConnected";

// The real dialog is a whole Redux-connected feature; this file only cares
// that the pending request is wired to it correctly, not what's inside.
const modalProps: {
  isOpen?: boolean;
  requestedViewFile?: string;
  requestedByPluginId?: string;
  onClose?: () => void;
} = {};

vi.mock("@renderer/components/connected/RepositoryViewModalConnected", () => ({
  RepositoryViewModalConnected: (props: {
    isOpen: boolean;
    requestedViewFile?: string;
    requestedByPluginId?: string;
    onClose: () => void;
  }) => {
    modalProps.isOpen = props.isOpen;
    modalProps.requestedViewFile = props.requestedViewFile;
    modalProps.requestedByPluginId = props.requestedByPluginId;
    modalProps.onClose = props.onClose;
    return null;
  },
}));

// A real slice, not a closure variable: useSelector memoizes against the
// store's state snapshot, so a selector reading outside it never
// re-triggers on plain re-render, only on a real dispatch.
const SET_CURRENT_REPOSITORY_PATH = "test/setCurrentRepositoryPath";
interface CurrentRepositoryPathAction {
  type: typeof SET_CURRENT_REPOSITORY_PATH;
  payload: string | undefined;
}
const setCurrentRepositoryPath = (
  repositoryPath: string | undefined
): CurrentRepositoryPathAction => ({
  type: SET_CURRENT_REPOSITORY_PATH,
  payload: repositoryPath,
});
function currentRepositoryPathReducer(
  state: string | undefined = "/repos/fortnite-a",
  action: CurrentRepositoryPathAction
): string | undefined {
  return action.type === SET_CURRENT_REPOSITORY_PATH ? action.payload : state;
}

vi.mock("@renderer/state/selectors/lastLoadedRepositorySelector", () => ({
  lastLoadedRepositoryRepositoryPathSelector: (state: {
    currentRepositoryPath?: string;
  }) => state.currentRepositoryPath,
}));

const makeStore = () =>
  configureStore({
    reducer: {
      workspaceViewRequest: workspaceViewRequestReducer,
      currentRepositoryPath: currentRepositoryPathReducer,
    },
  });

beforeEach(() => {
  modalProps.isOpen = undefined;
  modalProps.requestedViewFile = undefined;
  modalProps.requestedByPluginId = undefined;
  modalProps.onClose = undefined;
});

describe("WorkspaceViewRequestModalConnected", () => {
  it("renders nothing when there's no pending request", () => {
    const { container } = render(
      <Provider store={makeStore()}>
        <WorkspaceViewRequestModalConnected />
      </Provider>
    );

    expect(container.firstChild).toBeNull();
    expect(modalProps.isOpen).toBeUndefined();
  });

  it("opens the dialog prefilled with the pending request once dispatched", () => {
    const store = makeStore();
    act(() => {
      store.dispatch(
        requestWorkspaceView({
          pluginId: "@lore/branch-explorer",
          viewFile: "LoreViews/weapons.view",
          repositoryPath: "/repos/fortnite-a",
        })
      );
    });

    render(
      <Provider store={store}>
        <WorkspaceViewRequestModalConnected />
      </Provider>
    );

    expect(modalProps.isOpen).toBe(true);
    expect(modalProps.requestedViewFile).toBe("LoreViews/weapons.view");
    expect(modalProps.requestedByPluginId).toBe("@lore/branch-explorer");
  });

  it("clears the pending request on close", () => {
    const store = makeStore();
    act(() => {
      store.dispatch(
        requestWorkspaceView({
          pluginId: "plugin-a",
          viewFile: "a.view",
          repositoryPath: "/repos/fortnite-a",
        })
      );
    });

    render(
      <Provider store={store}>
        <WorkspaceViewRequestModalConnected />
      </Provider>
    );

    act(() => {
      modalProps.onClose?.();
    });

    expect(store.getState().workspaceViewRequest.pending).toBeNull();
  });

  it("drops back to rendering nothing once the request is cleared directly", () => {
    const store = makeStore();
    act(() => {
      store.dispatch(
        requestWorkspaceView({
          pluginId: "plugin-a",
          viewFile: "a.view",
          repositoryPath: "/repos/fortnite-a",
        })
      );
    });

    const { container, rerender } = render(
      <Provider store={store}>
        <WorkspaceViewRequestModalConnected />
      </Provider>
    );
    expect(modalProps.isOpen).toBe(true);

    act(() => {
      store.dispatch(clearWorkspaceViewRequest());
    });
    rerender(
      <Provider store={store}>
        <WorkspaceViewRequestModalConnected />
      </Provider>
    );

    expect(container.firstChild).toBeNull();
  });

  it("clears the request and stops rendering when the repository changes after the request was issued", () => {
    // Default reducer state already matches the request below.
    const store = makeStore();
    act(() => {
      store.dispatch(
        requestWorkspaceView({
          pluginId: "plugin-a",
          viewFile: "a.view",
          repositoryPath: "/repos/fortnite-a",
        })
      );
    });

    render(
      <Provider store={store}>
        <WorkspaceViewRequestModalConnected />
      </Provider>
    );
    expect(modalProps.isOpen).toBe(true);

    // A real dispatch, not a prop/rerender — triggers the same path a real
    // repository switch would.
    act(() => {
      store.dispatch(setCurrentRepositoryPath("/repos/fortnite-b"));
    });

    // Cleared from the store, not just hidden from render.
    expect(store.getState().workspaceViewRequest.pending).toBeNull();
  });

  // Two clones share a URC id; only the path comparison catches this.
  it("never opens for a request issued for a different repository than the one currently loaded", () => {
    const store = makeStore();
    act(() => {
      store.dispatch(setCurrentRepositoryPath("/repos/fortnite-b"));
      store.dispatch(
        requestWorkspaceView({
          pluginId: "plugin-a",
          viewFile: "a.view",
          repositoryPath: "/repos/fortnite-a",
        })
      );
    });

    const { container } = render(
      <Provider store={store}>
        <WorkspaceViewRequestModalConnected />
      </Provider>
    );

    expect(container.firstChild).toBeNull();
    expect(modalProps.isOpen).toBeUndefined();
  });
});
