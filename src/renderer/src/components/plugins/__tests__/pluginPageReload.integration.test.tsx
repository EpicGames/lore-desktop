// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Integration test — a reloaded, removed or re-enabled page arrives under the
// same id carrying a new body object. These cover the surface cache's
// body-identity check and the keep-alive registry that sit on that path.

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
import { act, render, screen } from "@testing-library/react";
import { useEffect, useLayoutEffect, useSyncExternalStore } from "react";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PluginPageHost } from "../PluginPageHost";
import { PluginPageRoute } from "../PluginPageRoute";
import { __resetLazyPluginSurfaceCacheForTests } from "../PluginSurfaceRenderer";

import type {
  BrandedJsComponent,
  EmptySlotProps,
  JsInstance,
  PluginBridge,
  PluginContract,
} from "@lore-vcs/desktop-plugins-sdk";
import type { ContributionEntry } from "@renderer/plugins/contributionRegistry";
import type { PerPluginDataStore } from "@renderer/plugins/pluginDataStoreAdapter";
import type { ComponentType, ReactNode } from "react";

const PLUGIN = "@test/reloading";
const PAGE = "main";
const PAGE_PATH = "/repository/repo-1/page/%40test%2Freloading/main";
// A second keep-alive page, from a second plugin, so a removal test can show
// the host still renders the routes it did not remove. Page tags are keyed by
// pageId alone, so the id must differ from PAGE or the registry rejects it as
// a duplicate.
const BYSTANDER = "@test/bystander";
const BYSTANDER_PAGE = "side";
const BYSTANDER_PATH = "/repository/repo-1/page/%40test%2Fbystander/side";
const FILES_PATH = "/repository/repo-1/files";
const SCOPE = "repository-tabs";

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
  navigateRef = null;
});

function makeSyntheticBridge(pluginId: string): PluginBridge {
  registerPluginDataStore(pluginId, makeStubStore());
  return {
    pluginId,
    log: vi.fn(),
    // Pages only need a bridge to exist; none of these is called here.
    commands: {
      call: vi.fn(),
      stream: vi.fn(),
    } as unknown as PluginBridge["commands"],
    events: { on: vi.fn(), emit: vi.fn() } as unknown as PluginBridge["events"],
    data: { get: vi.fn(), on: vi.fn() } as unknown as PluginBridge["data"],
    dispose: vi.fn(),
  };
}

function providePageFor(
  pluginId: string,
  pageId: string,
  body: unknown,
  keepAlive: boolean
): void {
  contributionRegistry.provide(`page:${pageId}`, {
    pluginId,
    component: body,
    mode: "page",
    nav: {
      scope: SCOPE,
      label: pageId,
      icon: "FileIcon",
      priority: 50,
    },
    keepAlive,
    pageId,
  });
}

function providePage(body: unknown, keepAlive: boolean): void {
  providePageFor(PLUGIN, PAGE, body, keepAlive);
}

// The commit rendererEntryLoader performs for a staged reload: the previous
// bundle's contributions go and the replacement's land with no await between
// them, so a subscriber only ever sees the final state.
async function reload(body: unknown, keepAlive: boolean): Promise<void> {
  await act(async () => {
    contributionRegistry.disposePlugin(PLUGIN);
    providePage(body, keepAlive);
    await new Promise((r) => setTimeout(r, 0));
  });
}

// Disable / unlink / uninstall: the contribution goes and nothing replaces it,
// so the host's pruning effect drops the keep-alive entry.
async function removePlugin(pluginId: string): Promise<void> {
  await act(async () => {
    contributionRegistry.disposePlugin(pluginId);
    await new Promise((r) => setTimeout(r, 0));
  });
}

// Captures useNavigate so a test can change route without remounting the host.
function NavigatorCapture(): null {
  const navigate = useNavigate();
  useEffect(() => {
    navigateRef = (path: string) => navigate(path);
  }, [navigate]);
  return null;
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

function subscribeToPages(onChange: () => void): () => void {
  const disposable = contributionRegistry.subscribePages(SCOPE, onChange);
  return () => disposable.dispose();
}

function getPagesSnapshot(): readonly ContributionEntry[] {
  return contributionRegistry.getPages(SCOPE);
}

// Records whether `selector` is still in the document on each commit that
// changed the page scope, read from a LAYOUT effect: React has already applied
// that commit's DOM mutations but has not yet run the host's pruning effect.
// A body that only leaves the DOM once the prune lands therefore shows up here
// as a `true` frame, where the end-state assertions cannot see it.
function makePagePresenceProbe(selector: string, frames: boolean[]) {
  return makeCommitProbe(
    () => document.querySelector(selector) !== null,
    frames
  );
}

function makeCommitProbe<T>(read: () => T, frames: T[]) {
  return function CommitProbe(): null {
    const pages = useSyncExternalStore(subscribeToPages, getPagesSnapshot);
    // Keyed on `pages` so the effect runs once per page-scope commit.
    useLayoutEffect(() => {
      frames.push(read());
    }, [pages]);
    return null;
  };
}

// Host-container children laid out above the route's "not available"
// fallback that are not display:none, or null while the fallback is absent.
function visibleAboveUnavailable(): number | null {
  const fallback = document.querySelector(
    '[data-testid="plugin-page-unavailable"]'
  );
  if (!fallback?.parentElement) return null;
  let count = 0;
  for (const child of Array.from(fallback.parentElement.children)) {
    if (child === fallback) break;
    if ((child as HTMLElement).style.display !== "none") count++;
  }
  return count;
}

function renderHost(extra?: ReactNode): void {
  render(
    <MemoryRouter initialEntries={[PAGE_PATH]}>
      <PluginPageHost>
        <NavigatorCapture />
        {extra}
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
}

function bodyNamed(testId: string, text: string): ComponentType {
  return function Body() {
    return <div data-testid={testId}>{text}</div>;
  };
}

// A JsComponent page body that stamps `testId` into its container, so which
// bundle's instance is live is visible in the DOM and not only in the spies.
function makeJsBody(testId: string) {
  const dispose = vi.fn();
  const factory = vi.fn((el: HTMLElement): JsInstance<EmptySlotProps> => {
    const node = document.createElement("div");
    node.setAttribute("data-testid", testId);
    node.textContent = testId;
    el.appendChild(node);
    return { dispose };
  });
  const branded: BrandedJsComponent<EmptySlotProps, PluginContract> =
    defineJsComponent<EmptySlotProps, PluginContract>(factory);
  return { branded, factory, dispose };
}

describe("plugin page reload — PluginSurfaceRenderer wrapper cache", () => {
  it("renders the reloaded body for an inline (non-keep-alive) page", async () => {
    const BodyV1 = bodyNamed("body-v1", "v1");
    const BodyV2 = bodyNamed("body-v2", "v2");

    providePage(BodyV1, false);
    registerPluginBridge(PLUGIN, makeSyntheticBridge(PLUGIN));
    renderHost();

    await screen.findByTestId("body-v1");

    await reload(BodyV2, false);

    await screen.findByTestId("body-v2");
    expect(screen.queryByTestId("body-v1")).toBeNull();
  });

  it("invokes the reloaded lazySlot loader instead of replaying the first", async () => {
    const BodyV1 = bodyNamed("body-v1", "v1");
    const BodyV2 = bodyNamed("body-v2", "v2");
    const loaderV1 = vi.fn(async () => ({ default: BodyV1 }));
    const loaderV2 = vi.fn(async () => ({ default: BodyV2 }));

    providePage(lazySlot(loaderV1), false);
    registerPluginBridge(PLUGIN, makeSyntheticBridge(PLUGIN));
    renderHost();

    await screen.findByTestId("body-v1");
    expect(loaderV1).toHaveBeenCalledTimes(1);
    expect(loaderV2).not.toHaveBeenCalled();

    await reload(lazySlot(loaderV2), false);

    await screen.findByTestId("body-v2");
    expect(loaderV2).toHaveBeenCalledTimes(1);
    expect(loaderV1).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("body-v1")).toBeNull();
  });
});

describe("plugin page reload — PluginPageHost keep-alive registry", () => {
  it("renders the reloaded body for a keep-alive page whose routeKey never left the registry", async () => {
    const BodyV1 = bodyNamed("body-v1", "v1");
    const BodyV2 = bodyNamed("body-v2", "v2");

    providePage(BodyV1, true);
    registerPluginBridge(PLUGIN, makeSyntheticBridge(PLUGIN));
    renderHost();

    await screen.findByTestId("body-v1");

    // One tick, so the pruning effect never observes the key as absent and
    // the keep-alive entry registered for V1 survives the reload.
    await reload(BodyV2, true);

    await screen.findByTestId("body-v2");
    expect(screen.queryByTestId("body-v1")).toBeNull();
  });
});

describe("plugin page reload — keep-alive JsComponent body", () => {
  it("disposes the previous eager JsComponent instance and mounts the rebuild's", async () => {
    const v1 = makeJsBody("js-v1");
    const v2 = makeJsBody("js-v2");

    providePage(v1.branded, true);
    registerPluginBridge(PLUGIN, makeSyntheticBridge(PLUGIN));
    renderHost();

    await screen.findByTestId("js-v1");
    expect(v1.factory).toHaveBeenCalledTimes(1);
    expect(v1.dispose).not.toHaveBeenCalled();

    await reload(v2.branded, true);

    await screen.findByTestId("js-v2");
    expect(screen.queryByTestId("js-v1")).toBeNull();
    // One instance each way: the swap is an unmount of V1's adapter and a
    // mount of V2's, not a re-entrant factory call on either.
    expect(v1.dispose).toHaveBeenCalledTimes(1);
    expect(v1.factory).toHaveBeenCalledTimes(1);
    expect(v2.factory).toHaveBeenCalledTimes(1);
    expect(v2.dispose).not.toHaveBeenCalled();
  });

  it("mounts a lazy JsComponent body once across navigation, then swaps it on reload", async () => {
    const v1 = makeJsBody("js-v1");
    const v2 = makeJsBody("js-v2");
    const loaderV1 = vi.fn(async () => ({ default: v1.branded }));
    const loaderV2 = vi.fn(async () => ({ default: v2.branded }));

    providePage(lazySlot(loaderV1), true);
    registerPluginBridge(PLUGIN, makeSyntheticBridge(PLUGIN));
    renderHost();

    await screen.findByTestId("js-v1");
    expect(loaderV1).toHaveBeenCalledTimes(1);
    expect(v1.factory).toHaveBeenCalledTimes(1);

    await navigateAndWait(FILES_PATH, "files-page");
    await navigateAndWait(PAGE_PATH, "js-v1");

    // Hidden rather than unmounted, so neither the loader nor the factory
    // runs again and the instance is never disposed.
    expect(loaderV1).toHaveBeenCalledTimes(1);
    expect(v1.factory).toHaveBeenCalledTimes(1);
    expect(v1.dispose).not.toHaveBeenCalled();

    await reload(lazySlot(loaderV2), true);

    await screen.findByTestId("js-v2");
    expect(screen.queryByTestId("js-v1")).toBeNull();
    expect(v1.dispose).toHaveBeenCalledTimes(1);
    expect(loaderV2).toHaveBeenCalledTimes(1);
    expect(v2.factory).toHaveBeenCalledTimes(1);
    // The rebuild's loader ran instead of the first one being replayed.
    expect(loaderV1).toHaveBeenCalledTimes(1);
  });
});

describe("plugin page removal — keep-alive JsComponent body", () => {
  it("disposes the body in the commit that observes the removal and leaves other routes mounted", async () => {
    const frames: boolean[] = [];
    const PagePresenceProbe = makePagePresenceProbe(
      '[data-testid="js-v1"]',
      frames
    );
    const v1 = makeJsBody("js-v1");
    const bystander = makeJsBody("js-bystander");

    providePage(v1.branded, true);
    providePageFor(BYSTANDER, BYSTANDER_PAGE, bystander.branded, true);
    registerPluginBridge(PLUGIN, makeSyntheticBridge(PLUGIN));
    registerPluginBridge(BYSTANDER, makeSyntheticBridge(BYSTANDER));
    renderHost(<PagePresenceProbe />);

    await screen.findByTestId("js-v1");
    // Visit the bystander so the host holds a second keep-alive entry, then
    // come back: both are mounted, only this route is active.
    await navigateAndWait(BYSTANDER_PATH, "js-bystander");
    await navigateAndWait(PAGE_PATH, "js-v1");
    frames.length = 0;

    await removePlugin(PLUGIN);

    expect(screen.queryByTestId("js-v1")).toBeNull();
    expect(v1.dispose).toHaveBeenCalledTimes(1);
    // Exactly one frame, and it already had the body gone: the removal is not
    // deferred to the pruning effect's follow-up commit.
    expect(frames).toEqual([false]);
    // The route that was not removed is untouched.
    expect(screen.queryByTestId("js-bystander")).not.toBeNull();
    expect(bystander.dispose).not.toHaveBeenCalled();
  });

  it("shows the unavailable fallback in place, with no empty page box above it, in the removal commit", async () => {
    const frames: Array<number | null> = [];
    const LayoutProbe = makeCommitProbe(visibleAboveUnavailable, frames);
    const BodyV1 = bodyNamed("body-v1", "v1");

    providePage(BodyV1, true);
    registerPluginBridge(PLUGIN, makeSyntheticBridge(PLUGIN));
    renderHost(<LayoutProbe />);
    await screen.findByTestId("body-v1");
    frames.length = 0;

    await removePlugin(PLUGIN);

    await screen.findByTestId("plugin-page-unavailable");
    // The commit that observes the removal is the first frame the user can
    // see, since the prune effect may run after paint. Nothing visible may sit
    // above the fallback in it: an empty active wrapper would take the flex
    // space and push the message down until the prune lands.
    expect(frames[0]).toBe(0);
  });
});

describe("plugin page disable then enable", () => {
  it("mounts the re-enabled body rather than the disabled one", async () => {
    const BodyV1 = bodyNamed("body-v1", "v1");
    const BodyV2 = bodyNamed("body-v2", "v2");

    providePage(BodyV1, true);
    registerPluginBridge(PLUGIN, makeSyntheticBridge(PLUGIN));
    renderHost();

    await screen.findByTestId("body-v1");

    await removePlugin(PLUGIN);
    expect(screen.queryByTestId("body-v1")).toBeNull();

    // Re-enabled while the user is elsewhere, so the page's keep-alive entry
    // is registered fresh on the next visit rather than reused.
    await navigateAndWait(FILES_PATH, "files-page");
    await act(async () => {
      providePage(BodyV2, true);
      await new Promise((r) => setTimeout(r, 0));
    });
    await navigateAndWait(PAGE_PATH, "body-v2");

    expect(screen.queryByTestId("body-v1")).toBeNull();
  });

  it("invokes the re-enabled lazySlot loader rather than replaying the disabled one", async () => {
    const BodyV1 = bodyNamed("body-v1", "v1");
    const BodyV2 = bodyNamed("body-v2", "v2");
    const loaderV1 = vi.fn(async () => ({ default: BodyV1 }));
    const loaderV2 = vi.fn(async () => ({ default: BodyV2 }));

    providePage(lazySlot(loaderV1), true);
    registerPluginBridge(PLUGIN, makeSyntheticBridge(PLUGIN));
    renderHost();

    await screen.findByTestId("body-v1");
    expect(loaderV1).toHaveBeenCalledTimes(1);

    await removePlugin(PLUGIN);
    expect(screen.queryByTestId("body-v1")).toBeNull();

    await navigateAndWait(FILES_PATH, "files-page");
    await act(async () => {
      providePage(lazySlot(loaderV2), true);
      await new Promise((r) => setTimeout(r, 0));
    });
    await navigateAndWait(PAGE_PATH, "body-v2");

    // The surface cache is keyed by (pluginId, pageId) and survives the
    // disable, so only the body-identity check keeps it from serving the
    // disabled bundle's wrapper here.
    expect(loaderV2).toHaveBeenCalledTimes(1);
    expect(loaderV1).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("body-v1")).toBeNull();
  });
});
