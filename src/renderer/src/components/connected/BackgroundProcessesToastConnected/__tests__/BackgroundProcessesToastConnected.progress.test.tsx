// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// The toast is the only place a long sync reports itself, so it must render a
// determinate bar the moment the phase has a measurable total — and keep the
// failure bar's behaviour unchanged.
//
// @vitest-environment jsdom

import { configureStore } from "@reduxjs/toolkit";
import backgroundProcessesReducer, {
  addBackgroundProcess,
  ProcessStatus,
  setBackgroundProcessProgress,
} from "@renderer/state/slices/backgroundProcessesSlice";
import { render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { BackgroundProcessesToastConnected } from "../BackgroundProcessesToastConnected";

import type { SyncProgress } from "@renderer/utils/syncProgress";

// Keys and interpolation values are asserted directly; there is no locale to
// resolve in a unit test.
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) =>
      options ? `${key} ${JSON.stringify(options)}` : key,
  }),
}));

function renderToast(progress?: SyncProgress, status = ProcessStatus.RUNNING) {
  const store = configureStore({
    reducer: { backgroundProcesses: backgroundProcessesReducer },
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware({ serializableCheck: false }),
  });
  store.dispatch(
    addBackgroundProcess({
      id: "req-1",
      baseType: "lore/branchSwitch",
      status,
      messageKey: "branches.toast.switching",
      errorMessage: status === ProcessStatus.FAILED ? "boom" : undefined,
    })
  );
  if (progress) {
    store.dispatch(setBackgroundProcessProgress({ id: "req-1", progress }));
  }
  render(
    <Provider store={store}>
      <BackgroundProcessesToastConnected />
    </Provider>
  );
  return screen.getByRole("progressbar");
}

beforeEach(() => {
  (window as unknown as { api: Record<string, unknown> }).api = {
    onSetProcessMonitorExpanded: vi.fn(() => vi.fn()),
    sendProcessesStateToConsole: vi.fn(),
  };
});

describe("BackgroundProcessesToastConnected — sync progress", () => {
  it("stays indeterminate while the phase has nothing to measure", () => {
    const bar = renderToast({ phase: "resolving" });

    expect(bar.getAttribute("aria-valuenow")).toBeNull();
    expect(screen.getByText("toast.progress.resolving")).toBeTruthy();
  });

  it("renders a determinate value and the file counts while writing", () => {
    const bar = renderToast({
      phase: "writing",
      value: 42,
      filesDone: 21,
      filesTotal: 50,
    });

    expect(bar.getAttribute("aria-valuenow")).toBe("42");
    expect(
      screen.getByText(
        `toast.progress.files ${JSON.stringify({ done: 21, total: 50 })}`
      )
    ).toBeTruthy();
  });

  it("falls back to the phase label when no file total is known", () => {
    renderToast({ phase: "writing", value: 10 });

    expect(screen.getByText("toast.progress.writing")).toBeTruthy();
  });

  // 0 is a value, not an absence: an empty determinate bar must not fall back
  // to the indeterminate animation.
  it("renders a determinate empty bar at zero", () => {
    const bar = renderToast({
      phase: "writing",
      value: 0,
      filesDone: 0,
      filesTotal: 50,
    });

    expect(bar.getAttribute("aria-valuenow")).toBe("0");
    expect(
      screen.getByText(
        `toast.progress.files ${JSON.stringify({ done: 0, total: 50 })}`
      )
    ).toBeTruthy();
  });

  it("goes back to indeterminate with the finishing label", () => {
    const bar = renderToast({ phase: "finishing" });

    expect(bar.getAttribute("aria-valuenow")).toBeNull();
    expect(screen.getByText("toast.progress.finishing")).toBeTruthy();
  });

  it("keeps the operation label alongside the phase detail", () => {
    renderToast({ phase: "discovering" });

    expect(screen.getByText("branches.toast.switching")).toBeTruthy();
    expect(screen.getByText("toast.progress.discovering")).toBeTruthy();
  });

  // A failure fills the bar to close the operation off; that is not a
  // percentage, so no value label may appear.
  it("still fills the bar without a percentage on failure", () => {
    const bar = renderToast(undefined, ProcessStatus.FAILED);

    expect(bar.getAttribute("aria-valuenow")).toBe("100");
    expect(screen.queryByText("100%")).toBeNull();
    expect(screen.getByText("boom")).toBeTruthy();
  });

  it("mirrors the progress to the console as plain data", () => {
    renderToast({ phase: "writing", value: 42, filesDone: 21, filesTotal: 50 });

    const mirror = (
      window as unknown as {
        api: { sendProcessesStateToConsole: ReturnType<typeof vi.fn> };
      }
    ).api.sendProcessesStateToConsole;
    const [state] = mirror.mock.calls.at(-1) ?? [];
    expect(JSON.parse(JSON.stringify(state)).processes[0].progress).toEqual({
      phase: "writing",
      value: 42,
      filesDone: 21,
      filesTotal: 50,
    });
  });
});
