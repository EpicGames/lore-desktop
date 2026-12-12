// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// @vitest-environment jsdom

import config from "@shared/config";
import {
  act,
  cleanup,
  fireEvent,
  render,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ConsoleHeader } from "../ConsoleHeader";

type InsetCb = (e: unknown, height: number) => void;
type StateCb = (
  e: unknown,
  state: { isExpanded: boolean; processes: unknown[] }
) => void;

let currentInset = config.consoleHeightMinimized;
let insetCb: InsetCb | undefined;
let stateCb: StateCb | undefined;
const setConsoleHeight = vi.fn();
const setProcessMonitorExpandedInConsole = vi.fn();

beforeEach(() => {
  insetCb = undefined;
  currentInset = config.consoleHeightMinimized;
  stateCb = undefined;
  setConsoleHeight.mockReset();
  (window as unknown as { api: unknown }).api = {
    setConsoleHeight,
    setProcessMonitorExpandedInConsole,
    getConsoleInset: () => Promise.resolve(currentInset),
    onConsoleSetInset: (cb: InsetCb) => {
      insetCb = cb;
      return () => undefined;
    },
    onProcessesStateUpdate: (cb: StateCb) => {
      stateCb = cb;
      return () => undefined;
    },
  };
});

afterEach(cleanup);

describe("ConsoleHeader in the main window", () => {
  it("renders the collapsed bar at the bottom edge", () => {
    const { container } = render(<ConsoleHeader />);
    const bar = container.firstElementChild as HTMLElement;
    expect(bar.style.bottom).toBe("0px");
  });

  it("moves with the console inset", () => {
    const { container } = render(<ConsoleHeader />);
    act(() => insetCb?.({}, 232));
    const bar = container.firstElementChild as HTMLElement;
    expect(bar.style.bottom).toBe("200px");
  });

  it("picks up an expanded inset sent before it mounted", async () => {
    currentInset = 232;
    const { container } = render(<ConsoleHeader />);
    const bar = container.firstElementChild as HTMLElement;
    await waitFor(() => expect(bar.style.bottom).toBe("200px"));
  });

  it("prefers a pushed inset over a stale fetched one", async () => {
    currentInset = 232;
    const { container } = render(<ConsoleHeader />);
    act(() => insetCb?.({}, config.consoleHeightMinimized));
    await act(async () => undefined);
    const bar = container.firstElementChild as HTMLElement;
    expect(bar.style.bottom).toBe("0px");
  });

  it("expands on double click when collapsed", () => {
    const { container } = render(<ConsoleHeader />);
    const handle = container.firstElementChild
      ?.firstElementChild as HTMLElement;
    fireEvent.doubleClick(handle);
    expect(setConsoleHeight).toHaveBeenCalledWith(
      config.consoleHeightMaximized
    );
  });

  it("collapses on double click when expanded", () => {
    const { container } = render(<ConsoleHeader />);
    act(() => insetCb?.({}, config.consoleHeightMaximized));
    const handle = container.firstElementChild
      ?.firstElementChild as HTMLElement;
    fireEvent.doubleClick(handle);
    expect(setConsoleHeight).toHaveBeenCalledWith(
      config.consoleHeightMinimized
    );
  });

  it("renders the process monitor", () => {
    const { getByLabelText } = render(<ConsoleHeader />);
    act(() => stateCb?.({}, { isExpanded: true, processes: [{ id: "p" }] }));
    expect(getByLabelText("processes-progress-indicator")).toBeTruthy();
    expect(getByLabelText("processes-expand-collapse-button")).toBeTruthy();
  });
});
