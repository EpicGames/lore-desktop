// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import log from "electron-log";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  __resetPluginErrorListenerForTests,
  registerActivePluginSurface,
  unregisterActivePluginSurface,
} from "../pluginErrorListener";

vi.mock("electron-log", () => {
  const fns = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  };
  return { default: fns, ...fns };
});

const warn = log.warn as unknown as ReturnType<typeof vi.fn>;

function fireError(message: string): void {
  const event = new ErrorEvent("error", { message });
  window.dispatchEvent(event);
}

describe("pluginErrorListener benign-diagnostic filter", () => {
  beforeEach(() => {
    __resetPluginErrorListenerForTests();
    warn.mockClear();
    // A registered surface is the prerequisite for the listener to install
    // itself. Without this the window listener isn't active.
    registerActivePluginSurface(
      "@urc/hello::hello-widget",
      "@urc/hello",
      "hello-widget"
    );
  });

  afterEach(() => {
    unregisterActivePluginSurface("@urc/hello::hello-widget");
    __resetPluginErrorListenerForTests();
  });

  it("suppresses the 'ResizeObserver loop completed with undelivered notifications' warning", () => {
    fireError("ResizeObserver loop completed with undelivered notifications.");
    expect(warn).not.toHaveBeenCalled();
  });

  it("suppresses the legacy 'ResizeObserver loop limit exceeded' phrasing", () => {
    fireError("ResizeObserver loop limit exceeded");
    expect(warn).not.toHaveBeenCalled();
  });

  it("still logs non-benign errors with active-surface attribution", () => {
    fireError("boom: something actually broke");
    expect(warn).toHaveBeenCalledOnce();
    const args = warn.mock.calls[0];
    expect(args[0]).toBe("[plugin-ui] async error:");
    // Fourth arg is the active-surface snapshot — confirms attribution
    // path still runs for real errors.
    expect(args[3]).toEqual([
      { pluginId: "@urc/hello", surfaceId: "hello-widget" },
    ]);
  });
});
