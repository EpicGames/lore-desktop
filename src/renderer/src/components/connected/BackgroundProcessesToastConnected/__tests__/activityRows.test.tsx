// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Commands past the reveal threshold surface with their phase, elapsed time
// and, when cancellable, a Cancel action. Wording is asserted in the real
// locale.
//
// @vitest-environment jsdom

import { configureStore } from "@reduxjs/toolkit";
import backgroundProcessesReducer from "@renderer/state/slices/backgroundProcessesSlice";
import longRunningOperationsReducer, {
  addLongRunningOperation,
  setInFlightCommands,
} from "@renderer/state/slices/longRunningOperationsSlice";
import i18n from "@renderer/utils/i18n";
import { commandName } from "@renderer/utils/inFlightCommandNames";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { Provider } from "react-redux";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BackgroundProcessesToastConnected } from "../BackgroundProcessesToastConnected";

import type * as InFlightCommandNames from "@renderer/utils/inFlightCommandNames";
import type { InFlightCommand } from "@shared/inFlightCommands";

vi.mock("@renderer/utils/inFlightCommandNames", async (importOriginal) => {
  const actual = await importOriginal<typeof InFlightCommandNames>();
  return { ...actual, commandName: vi.fn(actual.commandName) };
});

const NOW = 1_700_000_000_000;

const command = (
  commandId: string,
  overrides: Partial<InFlightCommand> = {}
): InFlightCommand => ({
  commandId,
  command: "branchSwitch",
  repositoryPath: "/repo",
  phase: "working",
  trigger: "user",
  cancellable: false,
  startedAt: NOW - 4000,
  ...overrides,
});

const loreCancel = vi.fn();

const makeStore = () =>
  configureStore({
    reducer: {
      backgroundProcesses: backgroundProcessesReducer,
      longRunningOperations: longRunningOperationsReducer,
    },
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware({ serializableCheck: false }),
  });

function renderToast(existingStore?: ReturnType<typeof makeStore>) {
  const store = existingStore ?? makeStore();
  const { unmount } = render(
    <I18nextProvider i18n={i18n}>
      <Provider store={store}>
        <BackgroundProcessesToastConnected />
      </Provider>
    </I18nextProvider>
  );
  const push = (commands: InFlightCommand[]) =>
    act(() => {
      store.dispatch(setInFlightCommands(commands));
    });
  return { store, push, unmount };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  loreCancel.mockClear();
  (window as unknown as { api: Record<string, unknown> }).api = {
    onSetProcessMonitorExpanded: vi.fn(() => vi.fn()),
    sendProcessesStateToConsole: vi.fn(),
    loreCancel,
  };
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const rows = () => screen.queryAllByTestId("activity-row");

describe("activity rows", () => {
  it("renders nothing while main reports nothing", () => {
    renderToast();
    expect(rows()).toHaveLength(0);
  });

  it("names the command, its phase and elapsed time", () => {
    const { push } = renderToast();
    push([command("a", { phase: "waitingForLock" })]);
    expect(
      screen.getByText("branch switch: waiting for the repository lock… 4 s")
    ).toBeTruthy();
  });

  it.each([
    ["queued", "queued"],
    ["waitingForLock", "waiting for the repository lock"],
    ["working", "working in Lore"],
    ["showingResults", "showing results"],
  ] as const)("labels the %s phase", (phase, text) => {
    const { push } = renderToast();
    push([command("a", { phase })]);
    expect(screen.getByText(`branch switch: ${text}… 4 s`)).toBeTruthy();
  });

  it("lists user commands oldest first", () => {
    const { push } = renderToast();
    push([
      command("old", { command: "revisionCommit", startedAt: NOW - 9000 }),
      command("new", { command: "branchSwitch", startedAt: NOW - 4000 }),
    ]);
    const text = rows().map((row) => row.textContent);
    expect(text[0]).toContain("commit");
    expect(text[1]).toContain("branch switch");
  });

  it("shows Cancel only for a cancellable command and cancels its id", () => {
    const { push } = renderToast();
    push([
      command("fixed", { command: "revisionCommit", startedAt: NOW - 9000 }),
      command("readable", {
        command: "fileDiff",
        cancellable: true,
        startedAt: NOW - 5000,
      }),
    ]);
    const buttons = screen.getAllByRole("button", { name: "Cancel" });
    expect(buttons).toHaveLength(1);
    fireEvent.click(buttons[0]);
    expect(loreCancel).toHaveBeenCalledTimes(1);
    expect(loreCancel).toHaveBeenCalledWith("readable");
  });

  it("cancels an id containing a comma as exactly one command", () => {
    const { push } = renderToast();
    push([command("a,b", { cancellable: true })]);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(loreCancel).toHaveBeenCalledTimes(1);
    expect(loreCancel).toHaveBeenCalledWith("a,b");
  });

  it("collapses background commands into one row", () => {
    const { push } = renderToast();
    push([
      command("b1", {
        command: "repositoryStatus",
        trigger: "background",
        startedAt: NOW - 8000,
      }),
      command("b2", {
        command: "repositoryInfo",
        trigger: "background",
        startedAt: NOW - 4000,
      }),
      command("u", { startedAt: NOW - 5000 }),
    ]);
    expect(rows()).toHaveLength(2);
    expect(
      screen.getAllByText(
        /^Refreshing in the background: working in Lore… 8 s$/
      )
    ).toHaveLength(1);
  });

  it("cancels every cancellable background command from the collapsed row", () => {
    const { push } = renderToast();
    push([
      command("b1", { trigger: "background", cancellable: true }),
      command("b2", { trigger: "background", cancellable: false }),
      command("b3", { trigger: "background", cancellable: true }),
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(loreCancel.mock.calls).toEqual([["b1"], ["b3"]]);
  });

  it.each([
    ["branchList", "branch list"],
    ["revisionHistory", "revision history"],
  ])(
    "shows a %s command with its phase and a working Cancel",
    (name, label) => {
      const { push } = renderToast();
      push([
        command("read-1", {
          command: name,
          phase: "working",
          cancellable: true,
        }),
      ]);
      expect(rows()).toHaveLength(1);
      expect(screen.getByText(`${label}: working in Lore… 4 s`)).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
      expect(loreCancel).toHaveBeenCalledTimes(1);
      expect(loreCancel).toHaveBeenCalledWith("read-1");
    }
  );

  it("shows two concurrent background reads as one entry", () => {
    const { push } = renderToast();
    push([
      command("walk-1", {
        command: "revisionHistory",
        trigger: "background",
        cancellable: true,
        startedAt: NOW - 8000,
      }),
      command("walk-2", {
        command: "branchList",
        trigger: "background",
        cancellable: true,
        startedAt: NOW - 4000,
      }),
    ]);
    expect(rows()).toHaveLength(1);
    expect(
      screen.getAllByText(/^Refreshing in the background: .*… 8 s$/)
    ).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(loreCancel.mock.calls).toEqual([["walk-1"], ["walk-2"]]);
  });

  it("leaves out reads that already have their own row", () => {
    const { store, push } = renderToast();
    store.dispatch(
      addLongRunningOperation({
        commandId: "walk",
        operation: {
          loreCall: "revisionHistory",
          repositoryPath: "/repo",
          startedAt: NOW - 4000,
          hasProgressRow: true,
        },
      })
    );
    push([
      command("walk", {
        command: "revisionHistory",
        trigger: "background",
        cancellable: true,
      }),
    ]);
    expect(rows()).toHaveLength(0);
  });

  it("keeps the rows in one list, user rows first and the background row last", () => {
    const { push } = renderToast();
    push([
      command("old", { startedAt: NOW - 6000 }),
      command("new", { startedAt: NOW - 4000 }),
      command("bg", { trigger: "background" }),
    ]);
    const list = rows()[0].parentElement as HTMLElement;
    expect(list.parentElement?.children).toHaveLength(1);
    expect(list.children).toHaveLength(4);
    expect(
      rows().map((row) => row.textContent?.includes("Refreshing"))
    ).toEqual([false, false, true]);
  });

  it("keeps rows from re-rendering when only the summary objects change", () => {
    const { push } = renderToast();
    push([
      command("a", { cancellable: true }),
      command("b", { trigger: "background" }),
    ]);
    vi.mocked(commandName).mockClear();
    push([
      command("a", { cancellable: true }),
      command("b", { trigger: "background" }),
    ]);
    expect(commandName).not.toHaveBeenCalled();
    push([command("a", { cancellable: true, phase: "showingResults" })]);
    expect(commandName).toHaveBeenCalled();
  });

  it("drops a row once main stops reporting it", () => {
    const { push } = renderToast();
    push([command("a")]);
    expect(rows()).toHaveLength(1);
    push([]);
    expect(rows()).toHaveLength(0);
  });
});

describe("activity live region", () => {
  const region = () => screen.getByTestId("activity-live-region");

  it("is a polite status region", () => {
    renderToast();
    expect(region().getAttribute("aria-live")).toBe("polite");
    expect(region().getAttribute("role")).toBe("status");
  });

  it("announces a command once, not on every tick or phase change", () => {
    const { push } = renderToast();
    push([command("a")]);
    expect(region().textContent).toBe(
      "branch switch is taking longer than usual: working in Lore"
    );

    act(() => {
      vi.advanceTimersByTime(3000);
    });
    push([command("a", { phase: "showingResults" })]);
    expect(region().textContent).toBe(
      "branch switch is taking longer than usual: working in Lore"
    );
  });

  it("announces a newly appearing command and keeps its own text for the elapsed label out of the region", () => {
    const { push } = renderToast();
    push([command("a")]);
    push([
      command("a"),
      command("b", { command: "revisionCommit", startedAt: NOW - 3500 }),
    ]);
    expect(region().textContent).toBe(
      "commit is taking longer than usual: working in Lore"
    );
    expect(region().textContent).not.toMatch(/\d+ s/);
  });

  it("does not announce a running command again when the monitor remounts", () => {
    const first = renderToast();
    first.push([command("remount")]);
    expect(region().textContent).not.toBe("");
    first.unmount();
    renderToast(first.store);
    expect(region().textContent).toBe("");
  });

  it("does not announce a command again after it leaves the visible rows and returns", () => {
    const { store, push } = renderToast();
    push([command("a")]);
    act(() => {
      store.dispatch(
        addLongRunningOperation({
          commandId: "a",
          operation: {
            loreCall: "branchSwitch",
            repositoryPath: "/repo",
            startedAt: NOW,
            hasProgressRow: true,
          },
        })
      );
    });
    expect(rows()).toHaveLength(0);
    push([command("a"), command("b", { command: "revisionCommit" })]);
    expect(region().textContent).toBe(
      "commit is taking longer than usual: working in Lore"
    );
  });

  it("announces a new command that reuses an id after the old one ended while collapsed", () => {
    const { push } = renderToast();
    push([command("a", { startedAt: NOW - 5000 })]);
    expect(region().textContent).toContain("working in Lore");
    push([command("a", { command: "revisionCommit", startedAt: NOW - 4000 })]);
    expect(region().textContent).toBe(
      "commit is taking longer than usual: working in Lore"
    );
  });

  it("announces collapsed background work generically", () => {
    const { push } = renderToast();
    push([command("b", { trigger: "background" })]);
    expect(region().textContent).toBe(
      "Refreshing in the background is taking longer than usual"
    );
  });
});
