// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Tab View Contributions end-to-end: the real hook → NavigationTabs strip
// with PluginPageHost + PluginPageRoute, with Branch Explorer registered as a
// `contributesTo: "branches"` view.

import { lazySlot } from "@lore-vcs/desktop-plugins-sdk";
import { configureStore } from "@reduxjs/toolkit";
import { NavigationTabs } from "@renderer/components/NavigationTabs";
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
  useRepositoryTabs,
  type RepositoryTabsSelectorArgs,
} from "@renderer/state/selectors/repositoryTabsSelector";
import pluginContributionsReducer from "@renderer/state/slices/pluginContributionsSlice";
import {
  buildBranchesUrl,
  buildPluginPageUrl,
} from "@renderer/utils/urlHelpers";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { useMemo, useState } from "react";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import {
  beforeAll,
  beforeEach,
  afterEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { PluginPageHost } from "../PluginPageHost";
import { PluginPageRoute } from "../PluginPageRoute";
import { __resetLazyPluginSurfaceCacheForTests } from "../PluginSurfaceRenderer";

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

// jsdom lacks CSS.escape, called by react-aria's selection on Menu mount.
beforeAll(() => {
  const cssHost = globalThis as { CSS?: { escape: (s: string) => string } };
  if (typeof cssHost.CSS === "undefined") {
    cssHost.CSS = { escape: (s: string) => s };
  } else if (typeof cssHost.CSS.escape !== "function") {
    cssHost.CSS.escape = (s: string) => s;
  }
});

const REPO = "repo-1";
const PLUGIN = "@lore/branch-explorer";
const PAGE = "main";
const BRANCHES_PATH = buildBranchesUrl(REPO);
const EXPLORER_PATH = buildPluginPageUrl(REPO, PLUGIN, PAGE);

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

// Declares the body the way @lore/branch-explorer does, so mounting goes
// through the host's real lazySlot resolution (and its Suspense timing).
function lazyBody(Comp: ComponentType<Record<string, unknown>>) {
  return lazySlot(async () => ({ default: Comp }));
}

function registerExplorerPage(): void {
  contributionRegistry.provide("page:main", {
    pluginId: PLUGIN,
    component: lazyBody(ExplorerBody),
    mode: "page",
    nav: {
      scope: "repository-tabs",
      label: "Explorer view",
      icon: "BranchIcon",
      priority: 35,
      contributesTo: "branches",
      description: "Displays branches in a visualizer",
    },
    keepAlive: true,
    pageId: PAGE,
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

const selectorArgs: RepositoryTabsSelectorArgs = {
  repoId: REPO,
  branchName: "main",
  fileBrowserIcon: null,
  revisionsIcon: null,
  branchesIcon: null,
  fileBrowserLabel: "File Browser",
  revisionsLabel: "Revisions",
  branchesLabel: "Branches",
  fileBrowserPath: "/repository/repo-1/files-browser/tree/main/",
  revisionsPath: "/repository/repo-1/revisions",
  branchesPath: BRANCHES_PATH,
  branchesViewLabel: "List view",
  branchesViewDescription: "Displays branches as a list",
  resolveIcon: () => null,
};

// Mirrors NavigationTabsConnected's group -> props mapping.
function TabStrip() {
  const groups = useRepositoryTabs(selectorArgs);
  const location = useLocation();
  const tabsData = useMemo(
    () =>
      groups.map((group) => ({
        label: group.label,
        path: group.views[0].path,
        icon: group.icon,
        views:
          group.views.length > 1
            ? group.views.map((v) => ({
                label: v.label,
                path: v.path,
                description: v.description,
              }))
            : undefined,
      })),
    [groups]
  );
  return <NavigationTabs tabsData={tabsData} currentPath={location.pathname} />;
}

function ExplorerBody() {
  // Stable id: unchanged iff the React instance survives (keep-alive).
  const [id] = useState(() => Math.random().toString(36).slice(2));
  return (
    <div data-testid="explorer-body">
      <span data-testid="explorer-instance">{id}</span>
    </div>
  );
}

function setup(initialPath: string) {
  // A minimal Redux store is still needed for the trust map (useSelector
  // in useRepositoryTabs reads trustByPluginId).
  const store = configureStore({
    reducer: { pluginContributions: pluginContributionsReducer },
  });
  registerExplorerPage();
  registerPluginBridge(PLUGIN, makeSyntheticBridge(PLUGIN));

  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[initialPath]}>
        <PluginPageHost>
          <TabStrip />
          <Routes>
            <Route
              path="/repository/:repositoryId/branches"
              element={<div data-testid="branches-builtin">built-in list</div>}
            />
            <Route
              path="/repository/:repositoryId/page/:pluginId/:pageId"
              element={<PluginPageRoute />}
            />
          </Routes>
        </PluginPageHost>
      </MemoryRouter>
    </Provider>
  );
}

function openSwitcher() {
  fireEvent.click(screen.getByRole("button", { name: /view-switcher/i }));
}

describe("Tab View Contributions integration", () => {
  it("shows a single Branches tab with a switcher (no separate Branch Explorer tab)", () => {
    setup(BRANCHES_PATH);

    const tabs = screen.getAllByRole("tab");
    const labels = tabs.map((t) => t.textContent);
    expect(labels.filter((l) => l?.includes("Branch Explorer"))).toHaveLength(
      0
    );
    expect(labels.filter((l) => l?.includes("Branches"))).toHaveLength(1);

    openSwitcher();
    const items = screen.getAllByRole("menuitem");
    expect(items).toHaveLength(2);
    expect(within(items[0]).getByText("List view")).toBeTruthy();
    expect(within(items[1]).getByText("Explorer view")).toBeTruthy();
  });

  it("selecting Explorer view navigates to the plugin page route and mounts PluginPageRoute", async () => {
    setup(BRANCHES_PATH);
    expect(screen.getByTestId("branches-builtin")).toBeTruthy();

    openSwitcher();
    await act(async () => {
      fireEvent.click(screen.getByText("Explorer view"));
    });

    // Rendered through the existing plugin page route via PluginPageRoute.
    expect(await screen.findByTestId("explorer-body")).toBeTruthy();
    expect(invokeMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ pluginId: PLUGIN, pageId: PAGE })
    );
  });

  it("preserves the keep-alive instance across switching views and back", async () => {
    setup(EXPLORER_PATH);

    const initialId = (await screen.findByTestId("explorer-instance"))
      .textContent;

    openSwitcher();
    await act(async () => {
      fireEvent.click(screen.getByText("List view"));
    });
    expect(await screen.findByTestId("branches-builtin")).toBeTruthy();

    openSwitcher();
    await act(async () => {
      fireEvent.click(screen.getByText("Explorer view"));
    });

    const returnedId = (await screen.findByTestId("explorer-instance"))
      .textContent;
    expect(returnedId).toBe(initialId);
  });

  it("restores the Explorer view as the checked view on reload at its URL", async () => {
    setup(EXPLORER_PATH);
    await screen.findByTestId("explorer-body");

    openSwitcher();
    const items = screen.getAllByRole("menuitem");
    expect(within(items[1]).queryByTestId("view-checkmark")).toBeTruthy();
    expect(within(items[0]).queryByTestId("view-checkmark")).toBeNull();
  });
});
