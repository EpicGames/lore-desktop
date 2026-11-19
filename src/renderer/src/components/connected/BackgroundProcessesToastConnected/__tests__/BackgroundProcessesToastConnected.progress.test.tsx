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
  removeBackgroundProcess,
  revealBackgroundProcess,
  setBackgroundProcessProgress,
} from "@renderer/state/slices/backgroundProcessesSlice";
import { act, render, screen } from "@testing-library/react";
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

describe("BackgroundProcessesToastConnected — operation progress", () => {
  it("shows bytes when an upload has a byte total but no file total", () => {
    const bar = renderToast({
      phase: "uploading",
      value: 25,
      bytesDone: 512,
      bytesTotal: 2048,
    });

    expect(bar.getAttribute("aria-valuenow")).toBe("25");
    expect(
      screen.getByText(
        `toast.progress.bytes ${JSON.stringify({ done: "512 B", total: "2.0 KB" })}`
      )
    ).toBeTruthy();
  });

  it("shows the uploading label when there is nothing to size", () => {
    renderToast({ phase: "uploading" });

    expect(screen.getByText("toast.progress.uploading")).toBeTruthy();
  });

  it.each([
    ["staged", "toast.progress.staged"],
    ["unstaged", "toast.progress.unstaged"],
    ["reset", "toast.progress.reset"],
    ["revisions", "toast.progress.revisions"],
  ] as const)(
    "shows a running %s count on an indeterminate bar",
    (countKind, key) => {
      const bar = renderToast({ phase: "writing", processed: 7, countKind });

      expect(bar.getAttribute("aria-valuenow")).toBeNull();
      expect(
        screen.getByText(`${key} ${JSON.stringify({ count: 7 })}`)
      ).toBeTruthy();
    }
  );
});

describe("BackgroundProcessesToastConnected — deferred rows", () => {
  const renderRows = (rows: Array<{ id: string; isDeferred?: boolean }>) => {
    const store = configureStore({
      reducer: { backgroundProcesses: backgroundProcessesReducer },
      middleware: (getDefaultMiddleware) =>
        getDefaultMiddleware({ serializableCheck: false }),
    });
    for (const row of rows) {
      store.dispatch(
        addBackgroundProcess({
          id: row.id,
          // Distinct types so the rows don't collapse into one.
          baseType: `lore/op-${row.id}`,
          status: ProcessStatus.RUNNING,
          messageKey: `label-${row.id}`,
          ...(row.isDeferred ? { isDeferred: true } : {}),
        })
      );
    }
    render(
      <Provider store={store}>
        <BackgroundProcessesToastConnected />
      </Provider>
    );
    return store;
  };

  const mirror = () =>
    (
      window as unknown as {
        api: { sendProcessesStateToConsole: ReturnType<typeof vi.fn> };
      }
    ).api.sendProcessesStateToConsole;

  it("hides a deferred row from the toast and the console mirror", () => {
    renderRows([{ id: "a" }, { id: "b", isDeferred: true }]);

    expect(screen.getByText("label-a")).toBeTruthy();
    expect(screen.queryByText("label-b")).toBeNull();
    const [state] = mirror().mock.calls.at(-1) ?? [];
    expect(state.processes.map((row: { id: string }) => row.id)).toEqual(["a"]);
  });

  it("shows the row once it is revealed", () => {
    const store = renderRows([{ id: "b", isDeferred: true }]);

    act(() => {
      store.dispatch(revealBackgroundProcess({ id: "b" }));
    });

    expect(screen.getByText("label-b")).toBeTruthy();
  });

  // Hidden rows coming and going must not re-send anything to the console.
  it("does not re-mirror when only a hidden row changes", () => {
    const store = renderRows([{ id: "a" }]);
    const callsBefore = mirror().mock.calls.length;

    act(() => {
      store.dispatch(
        addBackgroundProcess({
          id: "c",
          baseType: "lore/op-c",
          status: ProcessStatus.RUNNING,
          isDeferred: true,
        })
      );
      store.dispatch(removeBackgroundProcess({ id: "c" }));
    });

    expect(mirror().mock.calls.length).toBe(callsBefore);
  });
});

describe("BackgroundProcessesToastConnected — detail matches the bar", () => {
  // Commit and clone measure the bar in bytes; a file count under it could read
  // "1 of 100 files" beside a nearly full bar.
  it("shows bytes instead of files when there is a byte total", () => {
    renderToast({
      phase: "writing",
      value: 90,
      filesDone: 1,
      filesTotal: 100,
      bytesDone: 1843,
      bytesTotal: 2048,
    });

    expect(
      screen.getByText(
        `toast.progress.bytes ${JSON.stringify({ done: "1.8 KB", total: "2.0 KB" })}`
      )
    ).toBeTruthy();
    expect(screen.queryByText(/toast\.progress\.files/)).toBeNull();
  });
});
