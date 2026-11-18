// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it, vi } from "vitest";

import { getDebugViewport, setDebugViewport } from "./debugState";
import { getEventHistory } from "./eventHistory";
import { instrumentIpcProvider } from "./instrumentIpcProvider";
import { branchListRequested } from "../state/actions/branchList";
import { createStoreWithIpcProvider } from "../state/store";

import type { IIpcProvider } from "../types/types";

vi.mock("./captureConsole", () => ({
  DEBUG_DUMP_ENABLED: false,
  getCapturedLogs: () => ({ errors: [], warnings: [] }),
  startConsoleCapture: () => {},
  stopConsoleCapture: () => {},
}));

const provider: IIpcProvider = { send: () => {}, on: () => {} };

describe("debug dump recorder with the flag off", () => {
  it("hands the host provider back untouched", () => {
    expect(instrumentIpcProvider(provider)).toBe(provider);
  });

  it("records nothing the store does", () => {
    const store = createStoreWithIpcProvider(provider);
    store.dispatch(branchListRequested());
    expect(getEventHistory()).toEqual({
      recentEvents: [],
      recentActions: [],
      pendingRequests: [],
    });
  });

  it("retains no viewport", () => {
    setDebugViewport({ x: 1, y: 2, scale: 3 }, { width: 4, height: 5 });
    expect(getDebugViewport()).toBeNull();
  });
});
