// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import {
  PluginPageHostContext,
  usePluginPageHost,
  type KeepAliveEntry,
  type PluginPageHostContextValue,
} from "../PluginPageHostContext";

import type { ReactNode } from "react";

const stubValue: PluginPageHostContextValue = {
  register: () => {},
  unregister: () => {},
};

function withProvider(value: PluginPageHostContextValue) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <PluginPageHostContext.Provider value={value}>
        {children}
      </PluginPageHostContext.Provider>
    );
  };
}

describe("usePluginPageHost", () => {
  it("returns a sentinel API when called outside a provider (no throw on hook call)", () => {
    // Plain reads must not throw — PluginPageRoute calls the hook
    // unconditionally even for non-keep-alive pages, and legacy callers
    // never wrap with PluginPageHost. Throwing here would force every
    // existing test fixture to add a provider wrapper.
    const { result } = renderHook(() => usePluginPageHost());
    expect(typeof result.current.register).toBe("function");
    expect(typeof result.current.unregister).toBe("function");
  });

  it("throws when register is called on the sentinel (catches mis-wired keep-alive)", () => {
    // The mis-wiring catch: a route that opts into keep-alive but is
    // mounted outside any PluginPageHost will reach for register and
    // fail loud rather than silently no-op.
    const { result } = renderHook(() => usePluginPageHost());
    const entry: KeepAliveEntry = {
      pluginId: "@urc/demo",
      pageId: "main",
      page: {
        kind: "page",
        pluginId: "@urc/demo",
        id: "main",
        src: "dist/pages/main.js",
        nav: { scope: "repository-tabs", label: "Demo", icon: "FileIcon" },
      },
    };
    expect(() => result.current.register("@urc/demo::main", entry)).toThrow();
    expect(() => result.current.unregister("@urc/demo::main")).toThrow();
  });

  it("returns the provided context value when consumed inside a provider", () => {
    const { result } = renderHook(() => usePluginPageHost(), {
      wrapper: withProvider(stubValue),
    });
    expect(result.current).toBe(stubValue);
  });
});

describe("KeepAliveEntry", () => {
  it("carries pluginId, pageId, and the page passed to PluginSurfaceRenderer", () => {
    // Pure type-shape lock-in. The entry must hold enough state for the
    // host to mount <PluginSurfaceRenderer pluginId={...} page={...} />
    // without going back to the contributions slice on every render.
    const entry: KeepAliveEntry = {
      pluginId: "@urc/demo",
      pageId: "main",
      page: {
        kind: "page",
        pluginId: "@urc/demo",
        id: "main",
        src: "dist/pages/main.js",
        nav: { scope: "repository-tabs", label: "Demo", icon: "FileIcon" },
      },
    };
    expect(entry.pluginId).toBe("@urc/demo");
    expect(entry.pageId).toBe("main");
    expect(entry.page.kind).toBe("page");
    expect(entry.page.src).toBe("dist/pages/main.js");
  });
});
