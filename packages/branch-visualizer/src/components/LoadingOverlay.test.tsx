// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

/**
 * @vitest-environment jsdom
 */
import { configureStore } from "@reduxjs/toolkit";
import { render } from "@testing-library/react";
import { Provider } from "react-redux";
import { describe, expect, it, vi } from "vitest";

import { LoadingOverlay } from "./LoadingOverlay";
import { setLanguage } from "../state/slices/languageSlice";
import { rootReducer } from "../state/store";

// @epicgames/eds-react ships raw .css imports that vitest cannot resolve for an
// externalized dep; only Text and themeVars are needed here.
vi.mock("@epicgames/eds-react", () => ({
  Text: ({
    children,
    variant: _variant,
    ...rest
  }: React.PropsWithChildren<{ variant?: string }>) => (
    <span {...rest}>{children}</span>
  ),
  themeVars: { color: { transparent: { dark: { "100": "#000" } } } },
}));

const renderOverlay = (total = 5) => {
  const store = configureStore({ reducer: rootReducer });
  store.dispatch(setLanguage({ language: "en", locale: "en" }));

  return render(
    <Provider store={store}>
      <LoadingOverlay isLoading current={2} total={total} />
    </Provider>
  );
};

describe("LoadingOverlay", () => {
  it("renders the overlay with progress text", () => {
    const { getByTestId } = renderOverlay();

    expect(getByTestId("loading-overlay")).toBeTruthy();
    expect(getByTestId("loading-progress").textContent).toBe(
      "Loading branches 2 / 5"
    );
  });

  it("shows the fetching message before branches arrive", () => {
    const { getByText } = renderOverlay(0);

    expect(getByText("Fetching branches...")).toBeTruthy();
  });
});
