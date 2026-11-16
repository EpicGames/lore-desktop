// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// @vitest-environment jsdom

// The modal's real entry points are separate component trees with no
// awareness of each other; simulated here as two unrelated render trees
// sharing one store.

import { configureStore } from "@reduxjs/toolkit";
import repositoryViewModalReducer from "@renderer/state/slices/repositoryViewModalSlice";
import { act, render } from "@testing-library/react";
import { Provider } from "react-redux";
import { describe, expect, it, vi } from "vitest";

import { useSingleRepositoryViewModalInstance } from "./useSingleRepositoryViewModalInstance";

const makeStore = () =>
  configureStore({
    reducer: { repositoryViewModal: repositoryViewModalReducer },
  });

function Probe({
  requestedIsOpen,
  onDeclined,
  onGrantedChange,
}: {
  requestedIsOpen: boolean;
  onDeclined: () => void;
  onGrantedChange: (granted: boolean) => void;
}) {
  const granted = useSingleRepositoryViewModalInstance(
    requestedIsOpen,
    onDeclined
  );
  onGrantedChange(granted);
  return null;
}

describe("useSingleRepositoryViewModalInstance", () => {
  it("grants the only requester", () => {
    const store = makeStore();
    const onDeclined = vi.fn();
    let granted: boolean | undefined;

    render(
      <Provider store={store}>
        <Probe
          requestedIsOpen
          onDeclined={onDeclined}
          onGrantedChange={(g) => {
            granted = g;
          }}
        />
      </Provider>
    );

    expect(granted).toBe(true);
    expect(onDeclined).not.toHaveBeenCalled();
    expect(store.getState().repositoryViewModal.ownerId).not.toBeNull();
  });

  it("declines a second, independent instance requesting open while the first still holds it", () => {
    const store = makeStore();
    const onDeclinedA = vi.fn();
    const onDeclinedB = vi.fn();
    let grantedB: boolean | undefined;

    render(
      <Provider store={store}>
        <Probe
          requestedIsOpen
          onDeclined={onDeclinedA}
          onGrantedChange={() => {}}
        />
      </Provider>
    );

    render(
      <Provider store={store}>
        <Probe
          requestedIsOpen
          onDeclined={onDeclinedB}
          onGrantedChange={(g) => {
            grantedB = g;
          }}
        />
      </Provider>
    );

    expect(grantedB).toBe(false);
    expect(onDeclinedB).toHaveBeenCalled();
    expect(onDeclinedA).not.toHaveBeenCalled();
  });

  it("never grants two requesters mounted together in the same commit", () => {
    const store = makeStore();
    const events: Array<{ who: "a" | "b"; granted: boolean }> = [];

    render(
      <Provider store={store}>
        <Probe
          requestedIsOpen
          onDeclined={vi.fn()}
          onGrantedChange={(g) => events.push({ who: "a", granted: g })}
        />
        <Probe
          requestedIsOpen
          onDeclined={vi.fn()}
          onGrantedChange={(g) => events.push({ who: "b", granted: g })}
        />
      </Provider>
    );

    const latest = { a: false, b: false };
    for (const event of events) {
      latest[event.who] = event.granted;
      expect(latest.a && latest.b).toBe(false);
    }
    // Settles on exactly one owner, not neither.
    expect(latest.a !== latest.b).toBe(true);
  });

  it("releases ownership once the owner's requestedIsOpen goes false, letting a later instance claim it", () => {
    const store = makeStore();
    let grantedA: boolean | undefined;

    const { rerender } = render(
      <Provider store={store}>
        <Probe
          requestedIsOpen
          onDeclined={vi.fn()}
          onGrantedChange={(g) => {
            grantedA = g;
          }}
        />
      </Provider>
    );
    expect(grantedA).toBe(true);

    act(() => {
      rerender(
        <Provider store={store}>
          <Probe
            requestedIsOpen={false}
            onDeclined={vi.fn()}
            onGrantedChange={(g) => {
              grantedA = g;
            }}
          />
        </Provider>
      );
    });
    expect(store.getState().repositoryViewModal.ownerId).toBeNull();

    let grantedB: boolean | undefined;
    render(
      <Provider store={store}>
        <Probe
          requestedIsOpen
          onDeclined={vi.fn()}
          onGrantedChange={(g) => {
            grantedB = g;
          }}
        />
      </Provider>
    );
    expect(grantedB).toBe(true);
  });

  it("releases ownership on unmount", () => {
    const store = makeStore();

    const { unmount } = render(
      <Provider store={store}>
        <Probe
          requestedIsOpen
          onDeclined={vi.fn()}
          onGrantedChange={() => {}}
        />
      </Provider>
    );
    expect(store.getState().repositoryViewModal.ownerId).not.toBeNull();

    act(() => {
      unmount();
    });
    expect(store.getState().repositoryViewModal.ownerId).toBeNull();
  });
});
