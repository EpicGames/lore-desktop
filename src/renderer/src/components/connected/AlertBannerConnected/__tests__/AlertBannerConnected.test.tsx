// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Tests AlertBannerConnected's auto-dismiss behavior: a banner with
// autoDismissMs removes itself after the timeout, while one without persists.
//
// @vitest-environment jsdom

import { configureStore } from "@reduxjs/toolkit";
import alertBannersReducer, {
  addAlertBanner,
  removeAlertBanner,
} from "@renderer/state/slices/alertBannersSlice";
import { act, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AlertBannerConnected } from "../AlertBannerConnected";

function makeStore() {
  return configureStore({
    reducer: { alertBanners: alertBannersReducer },
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware({ serializableCheck: false }),
  });
}

function renderWithStore(store: ReturnType<typeof makeStore>) {
  return render(
    <Provider store={store}>
      <AlertBannerConnected />
    </Provider>
  );
}

describe("AlertBannerConnected auto-dismiss", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("removes a banner after autoDismissMs plus the fade-out elapses", () => {
    const store = makeStore();
    store.dispatch(
      addAlertBanner({
        id: "merge",
        status: "informational",
        message: "Branch has been merged",
        autoDismissMs: 4000,
      })
    );
    renderWithStore(store);

    expect(screen.getByText("Branch has been merged")).toBeTruthy();

    // autoDismissMs elapses: fade begins but the banner is still in the store.
    act(() => {
      vi.advanceTimersByTime(4000);
    });
    expect(store.getState().alertBanners.alerts).toHaveLength(1);

    // After the fade-out transition it is removed.
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(store.getState().alertBanners.alerts).toHaveLength(0);
    expect(screen.queryByText("Branch has been merged")).toBeNull();
  });

  it("restarts the auto-dismiss timer when re-shown under a new id", () => {
    const store = makeStore();
    store.dispatch(
      addAlertBanner({
        id: "branch-merge-success-a",
        status: "informational",
        message: "Branch has been merged",
        autoDismissMs: 4000,
      })
    );
    renderWithStore(store);

    // Part-way through the first timer, a second merge re-shows the banner
    // under a new id (as the middleware does), remounting it with a fresh timer.
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    act(() => {
      store.dispatch(removeAlertBanner("branch-merge-success-a"));
      store.dispatch(
        addAlertBanner({
          id: "branch-merge-success-b",
          status: "informational",
          message: "Branch has been merged",
          autoDismissMs: 4000,
        })
      );
    });

    // 3s after the re-show is < 4s, so the fresh timer has not fired yet.
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(store.getState().alertBanners.alerts).toHaveLength(1);

    // Reaching the fresh 4s begins the fade; the fade-out then removes it.
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(store.getState().alertBanners.alerts).toHaveLength(0);
  });

  it("keeps a banner without autoDismissMs", () => {
    const store = makeStore();
    store.dispatch(
      addAlertBanner({
        id: "persistent",
        status: "warning",
        message: "Stays put",
      })
    );
    renderWithStore(store);

    act(() => {
      vi.advanceTimersByTime(60000);
    });

    expect(store.getState().alertBanners.alerts).toHaveLength(1);
    expect(screen.getByText("Stays put")).toBeTruthy();
  });
});
