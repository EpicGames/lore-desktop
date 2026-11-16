// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Integration test — PluginPageRoute end-to-end. Covers route param reading
// + page entry resolution from the contribution registry + page-body mount
// via PluginSurfaceRenderer, and the onPage activation IPC firing on route
// entry.

import { lazySlot } from "@lore-vcs/desktop-plugins-sdk";
import {
  contributionRegistry,
  __resetContributionRegistryForTests,
} from "@renderer/plugins/contributionRegistry";
import {
  __resetPluginBridgeRegistryForTests,
  registerPluginBridge,
} from "@renderer/plugins/pluginBridgeRegistry";
import {
  __resetPluginDataStoreRegistryForTests,
  registerPluginDataStore,
} from "@renderer/plugins/pluginDataStoreRegistry";
import { __resetPluginErrorListenerForTests } from "@renderer/plugins/pluginErrorListener";
import { ipcEvent } from "@shared/ipcEvents";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  PluginPageHostContext,
  type PluginPageHostContextValue,
} from "../PluginPageHostContext";
import { PluginPageRoute } from "../PluginPageRoute";
import { __resetLazyPluginSurfaceCacheForTests } from "../PluginSurfaceRenderer";

import type { PluginBridge } from "@lore-vcs/desktop-plugins-sdk";
import type { ContributionEntry as _ContributionEntry } from "@renderer/plugins/contributionRegistry";
import type { PerPluginDataStore } from "@renderer/plugins/pluginDataStoreAdapter";
import type { ComponentType, ReactNode } from "react";

const NOT_EXPOSED = Object.freeze({ exposed: false, value: undefined });

function makeStubStore(): PerPluginDataStore {
  return {
    get: () => NOT_EXPOSED,
    subscribe: () => () => {},
    set: () => {},
    trackHandle: () => {},
    handleDataSubNext: () => {},
    handleDataSubEnd: () => {},
    getAsync: () => Promise.resolve(NOT_EXPOSED),
    handleDataNext: () => {},
    handleDataError: () => {},
    // eslint-disable-next-line @typescript-eslint/no-empty-function
    onKeyEnd: () => ({ dispose() {} }),
    dispose: () => {},
  };
}

vi.mock("electron-log", () => {
  const fns = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  };
  return { default: fns, ...fns };
});

// Minimal window.electron shim so the useEffect's IPC dispatch has a
// callable target. The test captures invoke calls and asserts on the
// envelope shape + channel id.
const invokeMock = vi.fn(async () => undefined);

beforeEach(() => {
  __resetLazyPluginSurfaceCacheForTests();
  __resetPluginBridgeRegistryForTests();
  __resetPluginDataStoreRegistryForTests();
  __resetPluginErrorListenerForTests();
  __resetContributionRegistryForTests();
  invokeMock.mockClear();

  (window as unknown as { electron: unknown }).electron = {
    ipcRenderer: {
      invoke: invokeMock,
      on: vi.fn(() => () => {}),
      send: vi.fn(),
      off: vi.fn(),
    },
  };
});

afterEach(() => {
  __resetLazyPluginSurfaceCacheForTests();
  __resetPluginBridgeRegistryForTests();
  __resetPluginDataStoreRegistryForTests();
  __resetPluginErrorListenerForTests();
  __resetContributionRegistryForTests();
});

// Declares the body the way a plugin declares a lazy page, so mounting goes
// through the host's real lazySlot resolution (and its Suspense timing).
function lazyBody(Comp: ComponentType<Record<string, unknown>>) {
  return lazySlot(async () => ({ default: Comp }));
}

function registerPage(
  pluginId: string,
  pageId: string,
  body: unknown = () => null
): void {
  contributionRegistry.provide(`page:${pageId}`, {
    pluginId,
    component: body,
    mode: "page",
    nav: {
      scope: "repository-tabs",
      label: "Event Log",
      icon: "FileIcon",
      priority: 50,
    },
    pageId,
  });
}

function makeSyntheticBridge(pluginId: string): PluginBridge {
  registerPluginDataStore(pluginId, makeStubStore());
  return {
    pluginId,
    log: vi.fn(),
    commands: {
      register: vi.fn(() => ({ dispose: vi.fn() })),
      execute: vi.fn(async () => undefined),
    },
    events: {
      on: vi.fn(() => ({ dispose: vi.fn() })),
    },
    contributions: {
      statusBar: {
        add: vi.fn(() => ({ dispose: vi.fn() })),
        update: vi.fn(),
        remove: vi.fn(),
      },
    },
    dispose: vi.fn(),
  };
}

function renderAtPath(
  pathname: string,
  storeState: {
    pluginId?: string;
    pageId?: string;
    registerPage?: boolean;
    body?: unknown;
  }
) {
  if (storeState.registerPage && storeState.pluginId && storeState.pageId) {
    registerPage(storeState.pluginId, storeState.pageId, storeState.body);
    // Wire a synthetic bridge into the registry so
    // PluginSurfaceRenderer's usePluginBridge returns non-null.
    registerPluginBridge(
      storeState.pluginId,
      makeSyntheticBridge(storeState.pluginId)
    );
  }

  return render(
    <MemoryRouter initialEntries={[pathname]}>
      <Routes>
        <Route
          path="/repository/:repositoryId/page/:pluginId/:pageId"
          element={<PluginPageRoute />}
        />
      </Routes>
    </MemoryRouter>
  );
}

describe("PluginPageRoute", () => {
  it("mounts the page body via PluginSurfaceRenderer when contribution exists", async () => {
    const PageBody = () => (
      <div data-testid="hello-page-body">Plugin page body</div>
    );

    renderAtPath("/repository/repo-1/page/%40urc%2Ftest/event-log", {
      pluginId: "@urc/test",
      pageId: "event-log",
      registerPage: true,
      body: lazyBody(PageBody),
    });

    await waitFor(() => {
      expect(screen.getByTestId("hello-page-body")).toBeTruthy();
    });
  });

  it("renders fallback when no contribution matches the URL params", () => {
    renderAtPath("/repository/repo-1/page/%40urc%2Funknown/missing", {
      registerPage: false,
    });

    expect(screen.getByTestId("plugin-page-unavailable")).toBeTruthy();
  });

  it("dispatches the plugin:onPage IPC on route entry", async () => {
    const PageBody = () => <div>body</div>;

    renderAtPath("/repository/repo-1/page/%40urc%2Ftest/event-log", {
      pluginId: "@urc/test",
      pageId: "event-log",
      registerPage: true,
      body: lazyBody(PageBody),
    });

    await waitFor(() => {
      expect(invokeMock).toHaveBeenCalledWith(ipcEvent.PLUGIN_ON_PAGE, {
        pluginId: "@urc/test",
        pageId: "event-log",
      });
    });
  });

  // Renderer half. NOT a security control — same-realm code can invoke
  // the channel directly. These pin it as a correctness guard so it is not
  // later removed as "redundant with main" nor hardened as if it were a
  // boundary.
  it("does NOT dispatch plugin:onPage when the page is not registered at all", async () => {
    renderAtPath("/repository/repo-1/page/%40urc%2Funknown/missing", {
      registerPage: false,
    });

    // Settle the effect queue, then assert absence. Waiting for the fallback
    // to appear proves the component actually rendered — otherwise this would
    // pass vacuously against a component that never mounted.
    await waitFor(() => {
      expect(screen.getByTestId("plugin-page-unavailable")).toBeTruthy();
    });

    expect(invokeMock).not.toHaveBeenCalledWith(
      ipcEvent.PLUGIN_ON_PAGE,
      expect.anything()
    );
  });

  // The invariant is OWNERSHIP, so it needs two plugins. A single-plugin
  // "unregistered page" test cannot distinguish "no page anywhere" from "this
  // page belongs to someone else" — and the second is the case this guards.
  it("does NOT dispatch plugin:onPage when the page belongs to a DIFFERENT plugin", async () => {
    // @urc/owner really does register `event-log`. The URL claims @urc/impostor
    // owns it. getPage is keyed by `${pluginId}::${pageId}`, so the lookup
    // must miss and no activation may be requested for the impostor.
    registerPage("@urc/owner", "event-log");

    render(
      <MemoryRouter
        initialEntries={["/repository/repo-1/page/%40urc%2Fimpostor/event-log"]}
      >
        <Routes>
          <Route
            path="/repository/:repositoryId/page/:pluginId/:pageId"
            element={<PluginPageRoute />}
          />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByTestId("plugin-page-unavailable")).toBeTruthy();
    });

    expect(invokeMock).not.toHaveBeenCalledWith(
      ipcEvent.PLUGIN_ON_PAGE,
      expect.anything()
    );
  });

  it("does not dispatch plugin:onPage twice for the same (pluginId, pageId) across re-renders", async () => {
    const PageBody = () => <div>body</div>;

    const { rerender } = renderAtPath(
      "/repository/repo-1/page/%40urc%2Ftest/event-log",
      {
        pluginId: "@urc/test",
        pageId: "event-log",
        registerPage: true,
        body: lazyBody(PageBody),
      }
    );

    await waitFor(() => {
      expect(invokeMock).toHaveBeenCalledTimes(1);
    });

    // Re-render the tree shape — component identity stays the same, so
    // the useEffect deps don't change and the latch is still valid.
    rerender(
      <MemoryRouter
        initialEntries={["/repository/repo-1/page/%40urc%2Ftest/event-log"]}
      >
        <Routes>
          <Route
            path="/repository/:repositoryId/page/:pluginId/:pageId"
            element={<PluginPageRoute />}
          />
        </Routes>
      </MemoryRouter>
    );

    // Still one call after re-render.
    expect(invokeMock).toHaveBeenCalledTimes(1);
  });
});

// Keep-alive branch — when the resolved page entry carries
// keepAlive: true, PluginPageRoute delegates rendering to
// PluginPageHost (via context) and returns null itself. The plugin:onPage
// IPC dispatch and the strict-mode latch are preserved for both branches.
describe("PluginPageRoute keepAlive branch", () => {
  function registerKeepAlivePage(
    pluginId: string,
    pageId: string,
    keepAlive: boolean,
    body: unknown
  ): void {
    contributionRegistry.provide(`page:${pageId}`, {
      pluginId,
      component: body,
      mode: "page",
      nav: {
        scope: "repository-tabs",
        label: "Event Log",
        icon: "FileIcon",
        priority: 50,
      },
      keepAlive,
      pageId,
    });
  }

  function makeHostStub(): {
    api: PluginPageHostContextValue;
    register: ReturnType<typeof vi.fn>;
    unregister: ReturnType<typeof vi.fn>;
  } {
    const register = vi.fn();
    const unregister = vi.fn();
    return {
      api: { register, unregister },
      register,
      unregister,
    };
  }

  function renderWithHost(
    pathname: string,
    pluginId: string,
    pageId: string,
    keepAlive: boolean,
    hostApi: PluginPageHostContextValue,
    body: unknown
  ) {
    registerKeepAlivePage(pluginId, pageId, keepAlive, body);
    registerPluginBridge(pluginId, makeSyntheticBridge(pluginId));

    function HostWrapper({ children }: { children: ReactNode }) {
      return (
        <PluginPageHostContext.Provider value={hostApi}>
          {children}
        </PluginPageHostContext.Provider>
      );
    }

    return render(
      <HostWrapper>
        <MemoryRouter initialEntries={[pathname]}>
          <Routes>
            <Route
              path="/repository/:repositoryId/page/:pluginId/:pageId"
              element={<PluginPageRoute />}
            />
          </Routes>
        </MemoryRouter>
      </HostWrapper>
    );
  }

  it("returns null and registers with the host when the page opts into keep-alive", async () => {
    const PageBody = () => <div data-testid="ka-body">keep-alive body</div>;

    const host = makeHostStub();
    renderWithHost(
      "/repository/repo-1/page/%40urc%2Ftest/main",
      "@urc/test",
      "main",
      true,
      host.api,
      lazyBody(PageBody)
    );

    await waitFor(() => {
      expect(host.register).toHaveBeenCalledTimes(1);
    });

    // The route itself returns null — the body, if rendered at all, is
    // rendered by the host above the route, not by the route. With our
    // stubbed host (no rendering), no body should appear.
    expect(screen.queryByTestId("ka-body")).toBeNull();
  });

  it("does NOT call unregister on unmount (host owns lifetime)", async () => {
    const PageBody = () => <div data-testid="ka-body">keep-alive body</div>;

    const host = makeHostStub();
    const { unmount } = renderWithHost(
      "/repository/repo-1/page/%40urc%2Ftest/main",
      "@urc/test",
      "main",
      true,
      host.api,
      lazyBody(PageBody)
    );

    await waitFor(() => {
      expect(host.register).toHaveBeenCalled();
    });

    unmount();
    expect(host.unregister).not.toHaveBeenCalled();
  });

  it("renders inline (today's behavior) when keepAlive is false", async () => {
    const PageBody = () => <div data-testid="ka-false-body">inline body</div>;

    const host = makeHostStub();
    renderWithHost(
      "/repository/repo-1/page/%40urc%2Ftest/main",
      "@urc/test",
      "main",
      false,
      host.api,
      lazyBody(PageBody)
    );

    await screen.findByTestId("ka-false-body");
    expect(host.register).not.toHaveBeenCalled();
  });

  it("dispatches plugin:onPage IPC for the keep-alive branch too", async () => {
    const PageBody = () => <div data-testid="ka-body">keep-alive body</div>;

    const host = makeHostStub();
    renderWithHost(
      "/repository/repo-1/page/%40urc%2Ftest/main",
      "@urc/test",
      "main",
      true,
      host.api,
      lazyBody(PageBody)
    );

    await waitFor(() => {
      expect(invokeMock).toHaveBeenCalledWith(ipcEvent.PLUGIN_ON_PAGE, {
        pluginId: "@urc/test",
        pageId: "main",
      });
    });
  });
});
