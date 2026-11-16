// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Integration tests for the keep-alive end-to-end behavior. Wraps
// PluginPageRoute in PluginPageHost (like RepositoryRouteLayout does)
// and exercises navigation between routes via useNavigate to assert
// that kept-alive plugin pages survive route changes with their
// internal state intact.
//
// Mount/unmount and active-key visibility behavior in isolation is
// already covered by PluginPageHost.test.tsx; this suite proves the
// promise at the route + host integration layer.

import { defineJsComponent, lazySlot } from "@lore-vcs/desktop-plugins-sdk";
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
import {
  __resetPluginPageActivationForTests,
  pluginPageKeyFromPath,
  setActivePluginPage,
} from "@renderer/plugins/pluginPageActivation";
import { act, render, screen } from "@testing-library/react";
import { StrictMode, useEffect, useState } from "react";
import {
  MemoryRouter,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PluginPageHost } from "../PluginPageHost";
import { PluginPageRoute } from "../PluginPageRoute";
import { __resetLazyPluginSurfaceCacheForTests } from "../PluginSurfaceRenderer";

import type {
  EmptySlotProps,
  PluginBridge,
  PluginContract,
} from "@lore-vcs/desktop-plugins-sdk";
import type { PerPluginDataStore } from "@renderer/plugins/pluginDataStoreAdapter";
import type { ComponentType } from "react";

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
  const fns = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };
  return { default: fns, ...fns };
});

const invokeMock = vi.fn(async () => undefined);

let navigateRef: ((path: string) => void) | null = null;

beforeEach(() => {
  __resetLazyPluginSurfaceCacheForTests();
  __resetPluginBridgeRegistryForTests();
  __resetPluginDataStoreRegistryForTests();
  __resetPluginErrorListenerForTests();
  __resetContributionRegistryForTests();
  invokeMock.mockClear();
  navigateRef = null;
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
  __resetPluginPageActivationForTests();
  navigateRef = null;
});

// Declares the body the way a plugin declares a lazy page, so mounting goes
// through the host's real lazySlot resolution (and its Suspense timing).
function lazyBody(Comp: ComponentType<Record<string, unknown>>) {
  return lazySlot(async () => ({ default: Comp }));
}

function registerPage(
  pluginId: string,
  pageId: string,
  keepAlive: boolean | undefined,
  body: unknown = () => null
): void {
  contributionRegistry.provide(`page:${pageId}`, {
    pluginId,
    component: body,
    mode: "page",
    nav: {
      scope: "repository-tabs",
      label: pageId,
      icon: "FileIcon",
      priority: 50,
    },
    keepAlive,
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
    events: { on: vi.fn(() => ({ dispose: vi.fn() })) },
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

// Inner component that captures useNavigate into a module-level ref so
// tests can drive navigation without unmounting the host.
function NavigatorCapture() {
  const navigate = useNavigate();
  useEffect(() => {
    navigateRef = (path: string) => navigate(path);
  }, [navigate]);
  return null;
}

function makeMountTrackingBody(label: string) {
  return function Body() {
    // Capture an instance-stable id on first mount. If the React
    // instance survives, this id is unchanged across navigation; if
    // the tree was remounted, useState seeds a new id.
    const [id] = useState(
      () => `${label}-${Math.random().toString(36).slice(2)}`
    );
    return <div data-testid={`${label}-body`}>{id}</div>;
  };
}

interface SetupOpts {
  pages: Array<{
    pluginId: string;
    pageId: string;
    keepAlive?: boolean;
    body?: unknown;
  }>;
  initialPath: string;
  strictMode?: boolean;
}

// Stands in for pluginPageActivationMiddleware, which publishes activation
// from LOCATION_CHANGE. This suite runs without a redux store, so the same
// derivation is driven off the router directly.
function ActivationSync() {
  const { pathname } = useLocation();
  useEffect(() => {
    setActivePluginPage(pluginPageKeyFromPath(pathname));
  }, [pathname]);
  return null;
}

function setup(opts: SetupOpts) {
  for (const p of opts.pages) {
    registerPage(p.pluginId, p.pageId, p.keepAlive, p.body);
    registerPluginBridge(p.pluginId, makeSyntheticBridge(p.pluginId));
  }

  const Tree = (
    <MemoryRouter initialEntries={[opts.initialPath]}>
      <PluginPageHost>
        <ActivationSync />
        <NavigatorCapture />
        <Routes>
          <Route
            path="/repository/:repositoryId/page/:pluginId/:pageId"
            element={<PluginPageRoute />}
          />
          <Route
            path="/repository/:repositoryId/files"
            element={<div data-testid="files-page">files</div>}
          />
        </Routes>
      </PluginPageHost>
    </MemoryRouter>
  );
  const ui = opts.strictMode
    ? render(<StrictMode>{Tree}</StrictMode>)
    : render(Tree);
  return { ...ui };
}

async function navigateAndWait(
  path: string,
  awaitTestId: string
): Promise<void> {
  await act(async () => {
    navigateRef?.(path);
  });
  await screen.findByTestId(awaitTestId);
}

describe("plugin page keep-alive integration", () => {
  it("preserves the React instance when navigating away and back (keep-alive route)", async () => {
    const KeepAliveBody = makeMountTrackingBody("ka");

    setup({
      pages: [
        {
          pluginId: "@urc/test",
          pageId: "main",
          keepAlive: true,
          body: lazyBody(KeepAliveBody),
        },
      ],
      initialPath: "/repository/repo-1/page/%40urc%2Ftest/main",
    });

    await screen.findByTestId("ka-body");
    const initialId = screen.getByTestId("ka-body").textContent;

    await navigateAndWait("/repository/repo-1/files", "files-page");
    await navigateAndWait(
      "/repository/repo-1/page/%40urc%2Ftest/main",
      "ka-body"
    );

    expect(screen.getByTestId("ka-body").textContent).toBe(initialId);
  });

  it("remounts the React instance for non-keep-alive routes (regression guard)", async () => {
    const InlineBody = makeMountTrackingBody("inline");

    setup({
      pages: [
        {
          pluginId: "@urc/test",
          pageId: "main",
          keepAlive: undefined,
          body: lazyBody(InlineBody),
        },
      ],
      initialPath: "/repository/repo-1/page/%40urc%2Ftest/main",
    });

    await screen.findByTestId("inline-body");
    const firstId = screen.getByTestId("inline-body").textContent;

    await navigateAndWait("/repository/repo-1/files", "files-page");
    await navigateAndWait(
      "/repository/repo-1/page/%40urc%2Ftest/main",
      "inline-body"
    );

    // Non-keep-alive route's React tree is destroyed on navigate-away,
    // so the returned-to render produces a fresh useState seed.
    expect(screen.getByTestId("inline-body").textContent).not.toBe(firstId);
  });

  it("preserves the React tree when navigating between repositories (keep-alive route)", async () => {
    const KeepAliveBody = makeMountTrackingBody("ka");

    setup({
      pages: [
        {
          pluginId: "@urc/test",
          pageId: "main",
          keepAlive: true,
          body: lazyBody(KeepAliveBody),
        },
      ],
      initialPath: "/repository/repo-1/page/%40urc%2Ftest/main",
    });

    await screen.findByTestId("ka-body");
    const firstId = screen.getByTestId("ka-body").textContent;

    // Switch repos — different :repositoryId param, same plugin page.
    await navigateAndWait(
      "/repository/repo-2/page/%40urc%2Ftest/main",
      "ka-body"
    );

    expect(screen.getByTestId("ka-body").textContent).toBe(firstId);
  });

  it("does not produce duplicate registrations under React StrictMode", async () => {
    const KeepAliveBody = makeMountTrackingBody("ka");

    setup({
      pages: [
        {
          pluginId: "@urc/test",
          pageId: "main",
          keepAlive: true,
          body: lazyBody(KeepAliveBody),
        },
      ],
      initialPath: "/repository/repo-1/page/%40urc%2Ftest/main",
      strictMode: true,
    });

    const bodies = await screen.findAllByTestId("ka-body");
    expect(bodies).toHaveLength(1);
  });

  it("toggles entry visibility correctly across the active route", async () => {
    const KeepAliveBody = makeMountTrackingBody("ka");

    setup({
      pages: [
        {
          pluginId: "@urc/test",
          pageId: "main",
          keepAlive: true,
          body: lazyBody(KeepAliveBody),
        },
      ],
      initialPath: "/repository/repo-1/page/%40urc%2Ftest/main",
    });

    const body = await screen.findByTestId("ka-body");
    const entryContainer = body.parentElement;
    expect(entryContainer).not.toBeNull();
    expect((entryContainer as HTMLElement).style.display).not.toBe("none");

    await navigateAndWait("/repository/repo-1/files", "files-page");
    expect((entryContainer as HTMLElement).style.display).toBe("none");

    await navigateAndWait(
      "/repository/repo-1/page/%40urc%2Ftest/main",
      "ka-body"
    );
    expect((entryContainer as HTMLElement).style.display).not.toBe("none");
  });
});

describe("plugin page keep-alive teardown on plugin deactivation", () => {
  it("removes the registry entry and unmounts the React subtree when the contribution is disposed", async () => {
    let unmountCount = 0;
    function TrackedBody() {
      useEffect(() => {
        return () => {
          unmountCount++;
        };
      }, []);
      return <div data-testid="ka-body">tracked</div>;
    }

    // Register the page and capture the disposable.
    const _disposable = contributionRegistry.provide("page:main", {
      pluginId: "@urc/test",
      component: lazyBody(TrackedBody),
      mode: "page",
      nav: {
        scope: "repository-tabs",
        label: "main",
        icon: "FileIcon",
        priority: 50,
      },
      keepAlive: true,
      pageId: "main",
    });
    registerPluginBridge("@urc/test", makeSyntheticBridge("@urc/test"));

    const Tree = (
      <MemoryRouter
        initialEntries={["/repository/repo-1/page/%40urc%2Ftest/main"]}
      >
        <PluginPageHost>
          <Routes>
            <Route
              path="/repository/:repositoryId/page/:pluginId/:pageId"
              element={<PluginPageRoute />}
            />
          </Routes>
        </PluginPageHost>
      </MemoryRouter>
    );
    render(Tree);

    await screen.findByTestId("ka-body");
    expect(unmountCount).toBe(0);

    // Plugin deactivation flows through disposePlugin → registry
    // notifies → host's subscription re-fires → pruning effect drops
    // the registry entry → React unmounts the subtree.
    await act(async () => {
      contributionRegistry.disposePlugin("@urc/test");
      // Flush microtask for registry notification.
      await new Promise((r) => setTimeout(r, 0));
    });

    expect(screen.queryByTestId("ka-body")).toBeNull();
    expect(unmountCount).toBe(1);
  });
});

describe("plugin page keep-alive DOM identity (REQ-F-6(b))", () => {
  function StatefulDomBody() {
    return (
      <div
        data-testid="keep-alive-frame-host"
        style={{ width: "100%", height: "100%" }}
      >
        <iframe
          title="ka-iframe"
          src="about:blank"
          style={{ width: "100%", height: "100%", border: "none" }}
        />
      </div>
    );
  }

  it("preserves the embedded frame element AND its contentWindow across a navigate-away-and-back round trip", async () => {
    setup({
      pages: [
        {
          pluginId: "@urc/test",
          pageId: "main",
          keepAlive: true,
          body: lazyBody(StatefulDomBody),
        },
      ],
      initialPath: "/repository/repo-1/page/%40urc%2Ftest/main",
    });

    const initialContainer = await screen.findByTestId("keep-alive-frame-host");
    const initialIframe = initialContainer.querySelector("iframe");
    expect(initialIframe).not.toBeNull();
    const initialWindow = (initialIframe as HTMLIFrameElement).contentWindow;

    await navigateAndWait("/repository/repo-1/files", "files-page");
    await navigateAndWait(
      "/repository/repo-1/page/%40urc%2Ftest/main",
      "keep-alive-frame-host"
    );

    const returnedContainer = screen.getByTestId("keep-alive-frame-host");
    const returnedIframe = returnedContainer.querySelector("iframe");
    expect(returnedIframe).not.toBeNull();

    expect(returnedIframe).toBe(initialIframe);
    expect((returnedIframe as HTMLIFrameElement).contentWindow).toBe(
      initialWindow
    );
  });
});

describe("plugin page keep-alive with a JsComponent body", () => {
  // Keep-alive hides an inactive page with display:none rather than
  // unmounting it, so a JsComponent page's instance stays alive while hidden
  // — no visibility API, no re-entrant factory call. Its only teardown is the
  // React unmount, which is what removing the contribution triggers.
  it("mounts the factory once across a navigate-away-and-back round trip and disposes only when the contribution is removed", async () => {
    let factoryCalls = 0;
    let disposeCalls = 0;
    const branded = defineJsComponent<EmptySlotProps, PluginContract>(
      (el, _props, _ctx) => {
        factoryCalls++;
        const node = document.createElement("div");
        node.setAttribute("data-testid", "js-ka-body");
        node.textContent = "js keep-alive";
        el.appendChild(node);
        return {
          dispose() {
            disposeCalls++;
          },
        };
      }
    );

    contributionRegistry.provide("page:main", {
      pluginId: "@urc/test",
      component: branded,
      mode: "page",
      nav: {
        scope: "repository-tabs",
        label: "main",
        icon: "FileIcon",
        priority: 50,
      },
      keepAlive: true,
      pageId: "main",
    });
    registerPluginBridge("@urc/test", makeSyntheticBridge("@urc/test"));

    render(
      <MemoryRouter
        initialEntries={["/repository/repo-1/page/%40urc%2Ftest/main"]}
      >
        <PluginPageHost>
          <NavigatorCapture />
          <Routes>
            <Route
              path="/repository/:repositoryId/page/:pluginId/:pageId"
              element={<PluginPageRoute />}
            />
            <Route
              path="/repository/:repositoryId/files"
              element={<div data-testid="files-page">files</div>}
            />
          </Routes>
        </PluginPageHost>
      </MemoryRouter>
    );

    const body = await screen.findByTestId("js-ka-body");
    expect(factoryCalls).toBe(1);
    expect(disposeCalls).toBe(0);

    await navigateAndWait("/repository/repo-1/files", "files-page");
    // Still in the document, just hidden — the instance was never torn down.
    expect(screen.getByTestId("js-ka-body")).toBe(body);
    expect(disposeCalls).toBe(0);

    await navigateAndWait(
      "/repository/repo-1/page/%40urc%2Ftest/main",
      "js-ka-body"
    );
    expect(screen.getByTestId("js-ka-body")).toBe(body);
    expect(factoryCalls).toBe(1);
    expect(disposeCalls).toBe(0);

    await act(async () => {
      contributionRegistry.disposePlugin("@urc/test");
      await new Promise((r) => setTimeout(r, 0));
    });

    expect(screen.queryByTestId("js-ka-body")).toBeNull();
    expect(disposeCalls).toBe(1);
  });
});

describe("plugin page keep-alive teardown on plugin hot-reload", () => {
  it("tears down the existing instance and mounts a fresh one on the next visit after a reload", async () => {
    const FirstBody = makeMountTrackingBody("ka");

    setup({
      pages: [
        {
          pluginId: "@urc/test",
          pageId: "main",
          keepAlive: true,
          body: lazyBody(FirstBody),
        },
      ],
      initialPath: "/repository/repo-1/page/%40urc%2Ftest/main",
    });

    await screen.findByTestId("ka-body");
    const beforeReloadId = screen.getByTestId("ka-body").textContent;

    // Simulate hot reload: dispose plugin (removes contributions) followed
    // by re-registration. The host drops the old entry on remove;
    // PluginPageRoute re-registers a fresh entry when the next mount happens.
    await act(async () => {
      contributionRegistry.disposePlugin("@urc/test");
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(screen.queryByTestId("ka-body")).toBeNull();

    // A reload re-registers the page carrying a NEW body object; the surface
    // cache's body-identity check is what makes the next mount use it.
    const SecondBody = makeMountTrackingBody("ka");
    registerPluginBridge("@urc/test", makeSyntheticBridge("@urc/test"));

    await act(async () => {
      registerPage("@urc/test", "main", true, lazyBody(SecondBody));
      await new Promise((r) => setTimeout(r, 0));
    });

    await screen.findByTestId("ka-body");
    const afterReloadId = screen.getByTestId("ka-body").textContent;

    expect(afterReloadId).not.toBe(beforeReloadId);
  });
});
