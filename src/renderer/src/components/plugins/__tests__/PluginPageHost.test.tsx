// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Unit tests for PluginPageHost's core behaviors: passthrough rendering,
// idempotent register, active-key visibility toggling, unregister, and
// contributions-driven pruning. Navigation survival, deactivation, and
// hot-reload scenarios live in dedicated integration tests.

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
import {
  __resetPluginPageActivationForTests,
  setActivePluginPage,
} from "@renderer/plugins/pluginPageActivation";
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PluginPageHost } from "../PluginPageHost";
import { usePluginPageHost } from "../PluginPageHostContext";
import { __resetLazyPluginSurfaceCacheForTests } from "../PluginSurfaceRenderer";

import type { KeepAliveEntry } from "../PluginPageHostContext";
import type { PluginBridge } from "@lore-vcs/desktop-plugins-sdk";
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

beforeEach(() => {
  __resetLazyPluginSurfaceCacheForTests();
  __resetPluginBridgeRegistryForTests();
  __resetPluginDataStoreRegistryForTests();
  __resetPluginErrorListenerForTests();
  __resetContributionRegistryForTests();
  __resetPluginPageActivationForTests();
});

afterEach(() => {
  __resetLazyPluginSurfaceCacheForTests();
  __resetPluginBridgeRegistryForTests();
  __resetPluginDataStoreRegistryForTests();
  __resetPluginErrorListenerForTests();
  __resetContributionRegistryForTests();
  __resetPluginPageActivationForTests();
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
      label: pageId,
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

function makeEntry(pluginId: string, pageId: string): KeepAliveEntry {
  const regEntry = contributionRegistry.getPage(pluginId, pageId);
  return {
    pluginId,
    pageId,
    entry: regEntry ?? {
      pluginId,
      component: () => null,
      mode: "page",
      nav: { scope: "repository-tabs", label: pageId, icon: "FileIcon" },
      pageId,
    },
  };
}

// Helper: render a body that exposes the host's context API via callbacks
// so individual tests can drive register/unregister without needing a full
// PluginPageRoute mount. Which entry is visible comes from the activation
// store, not from this API.
function HostController({
  onMount,
}: {
  onMount: (api: ReturnType<typeof usePluginPageHost>) => void;
}) {
  const api = usePluginPageHost();
  onMount(api);
  return null;
}

interface RenderHostOptions {
  registerPages?: Array<{
    pluginId: string;
    pageId: string;
    body?: unknown;
  }>;
}

function renderHost(opts: RenderHostOptions = {}) {
  if (opts.registerPages && opts.registerPages.length > 0) {
    for (const page of opts.registerPages) {
      registerPage(page.pluginId, page.pageId, page.body);
      registerPluginBridge(page.pluginId, makeSyntheticBridge(page.pluginId));
    }
  }
  let api: ReturnType<typeof usePluginPageHost> | null = null;
  const ui = render(
    <PluginPageHost>
      <HostController
        onMount={(a) => {
          api = a;
        }}
      />
      <div data-testid="outlet-stub">outlet</div>
    </PluginPageHost>
  );
  if (api === null) throw new Error("host API never captured");
  return { ...ui, api: api as ReturnType<typeof usePluginPageHost> };
}

describe("PluginPageHost", () => {
  it("renders its children passthrough (outlet stays mounted)", () => {
    const { getByTestId } = renderHost();
    expect(getByTestId("outlet-stub").textContent).toBe("outlet");
  });

  it("renders a registered entry hidden until it becomes the active page", async () => {
    const PageBody = () => (
      <div data-testid="kept-alive-body">kept-alive body</div>
    );

    const { api } = renderHost({
      registerPages: [
        { pluginId: "@urc/test", pageId: "main", body: lazyBody(PageBody) },
      ],
    });

    act(() => {
      api.register("@urc/test::main", makeEntry("@urc/test", "main"));
    });

    await screen.findByTestId("kept-alive-body");
    const container = screen.getByTestId("kept-alive-body").parentElement;
    expect(container).not.toBeNull();
    expect((container as HTMLElement).style.display).toBe("none");

    act(() => {
      setActivePluginPage("@urc/test::main");
    });
    expect((container as HTMLElement).style.display).not.toBe("none");

    // And hides again the moment the router leaves it.
    act(() => {
      setActivePluginPage(null);
    });
    expect((container as HTMLElement).style.display).toBe("none");
  });

  it("is idempotent on duplicate register calls (Strict Mode safety)", async () => {
    const PageBody = () => (
      <div data-testid="kept-alive-body">kept-alive body</div>
    );

    const { api } = renderHost({
      registerPages: [
        { pluginId: "@urc/test", pageId: "main", body: lazyBody(PageBody) },
      ],
    });

    act(() => {
      const entry = makeEntry("@urc/test", "main");
      api.register("@urc/test::main", entry);
      api.register("@urc/test::main", entry);
      api.register("@urc/test::main", entry);
    });

    const bodies = await screen.findAllByTestId("kept-alive-body");
    expect(bodies).toHaveLength(1);
  });

  it("unregister drops the entry and unmounts its body", async () => {
    const PageBody = () => (
      <div data-testid="kept-alive-body">kept-alive body</div>
    );

    const { api } = renderHost({
      registerPages: [
        { pluginId: "@urc/test", pageId: "main", body: lazyBody(PageBody) },
      ],
    });

    act(() => {
      api.register("@urc/test::main", makeEntry("@urc/test", "main"));
    });
    await screen.findByTestId("kept-alive-body");

    act(() => {
      api.unregister("@urc/test::main");
    });
    expect(screen.queryByTestId("kept-alive-body")).toBeNull();
  });

  it("prunes registry entries whose (pluginId, pageId) is no longer in the contribution registry", async () => {
    const PageBody = () => (
      <div data-testid="kept-alive-body">kept-alive body</div>
    );

    const { api } = renderHost({
      registerPages: [
        { pluginId: "@urc/test", pageId: "main", body: lazyBody(PageBody) },
      ],
    });

    act(() => {
      api.register("@urc/test::main", makeEntry("@urc/test", "main"));
    });
    await screen.findByTestId("kept-alive-body");

    // Plugin deactivates → contributions disposed → host's subscription
    // re-fires → pruning effect drops the registry entry → body
    // unmounts within the same render commit triggered by the notification.
    await act(async () => {
      contributionRegistry.disposePlugin("@urc/test");
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(screen.queryByTestId("kept-alive-body")).toBeNull();
  });
});
