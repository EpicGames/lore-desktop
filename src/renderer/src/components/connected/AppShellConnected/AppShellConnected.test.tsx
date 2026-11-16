// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// @vitest-environment jsdom

import { configureStore } from "@reduxjs/toolkit";
import pluginsScreenReducer, {
  closePluginsScreen,
  initialStateValue,
  openPluginsScreen,
} from "@renderer/state/slices/pluginsScreenSlice";
import { act, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { describe, expect, it } from "vitest";

import { AppShellConnected } from "./AppShellConnected";

const makeStore = () =>
  configureStore({
    reducer: { pluginsScreen: pluginsScreenReducer },
    preloadedState: { pluginsScreen: initialStateValue },
  });

describe("AppShellConnected", () => {
  it("makes the app inert only while the Plugins screen is open", () => {
    const store = makeStore();
    render(
      <Provider store={store}>
        <AppShellConnected>
          <button type="button">inside</button>
        </AppShellConnected>
      </Provider>
    );
    const shell = screen.getByTestId("app-shell");

    expect(shell.hasAttribute("inert")).toBe(false);
    expect(screen.getByText("inside")).toBeTruthy();

    act(() => {
      store.dispatch(openPluginsScreen());
    });
    expect(shell.hasAttribute("inert")).toBe(true);

    act(() => {
      store.dispatch(closePluginsScreen());
    });
    expect(shell.hasAttribute("inert")).toBe(false);
  });
});
