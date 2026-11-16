// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Renders the real sidebar and the real submit form together: the staging
// status used to be rendered by both, so neither alone can prove it shows once.
//
// @vitest-environment jsdom

import { configureStore } from "@reduxjs/toolkit";
import repositoriesReducer from "@renderer/state/slices/repositoriesSlice";
import submitFlowReducer from "@renderer/state/slices/submitFlowSlice";
import { render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { describe, expect, it, vi } from "vitest";

vi.mock("@renderer/state/store", () => ({
  history: { block: () => () => {} },
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@renderer/components/connected/SubmitFlowStatusConnected", () => ({
  SubmitFlowStatusConnected: () => <div data-testid="submit-flow-status" />,
}));

vi.mock("@renderer/components/connected/CancelFlowButtonConnected", () => ({
  CancelFlowButtonConnected: () => null,
}));

vi.mock("@renderer/components/connected/BackToFileBrowserConnected", () => ({
  BackToFileBrowserConnected: () => null,
}));

vi.mock("@renderer/components/connected/SubmitFlowFilesTreeConnected", () => ({
  SubmitFlowFilesTreeConnected: () => null,
}));

vi.mock("@renderer/components/connected/SubmitFlowHeaderMenuConnected", () => ({
  SubmitFlowHeaderMenuConnected: () => null,
}));

const { SubmitFlowSidebarConnected } =
  await import("../SubmitFlowSidebarConnected");

const makeStore = () =>
  configureStore({
    reducer: {
      repositories: repositoriesReducer,
      submitFlow: submitFlowReducer,
      revisions: () => ({ isCommitting: false }),
      router: () => ({ location: { pathname: "/submit/files" } }),
    },
    middleware: (getDefault) =>
      getDefault({ serializableCheck: false, immutableCheck: false }),
  });

describe("SubmitFlowSidebarConnected staging status", () => {
  it("renders the staging status exactly once", () => {
    render(
      <Provider store={makeStore()}>
        <SubmitFlowSidebarConnected />
      </Provider>
    );

    expect(screen.getAllByTestId("submit-flow-status")).toHaveLength(1);
  });
});
