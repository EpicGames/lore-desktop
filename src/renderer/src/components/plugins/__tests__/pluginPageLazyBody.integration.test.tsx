// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Integration test — proves that a plugin page's tab renders at
// renderer boot without loading the page body.
//
// CRITICAL: nothing here may pre-resolve the body into the surface cache.
// The assertion is that the declared lazySlot loader has NOT run yet, so any
// shortcut past the real resolution path makes this test vacuous.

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
import { act, render, screen, waitFor } from "@testing-library/react";
import { useMemo } from "react";
import { Provider } from "react-redux";
import {
  MemoryRouter,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router-dom";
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
  const fns = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  };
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
const PLUGIN = "@demo/bookmarks";
const PAGE = "favourites";
const BRANCHES_PATH = buildBranchesUrl(REPO);
const FAVOURITES_PATH = buildPluginPageUrl(REPO, PLUGIN, PAGE);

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

// Captures useNavigate so tests can drive navigation.
let navigateRef: ((path: string) => void) | null = null;

function NavigatorCapture() {
  const navigate = useNavigate();
  navigateRef = (path: string) => navigate(path);
  return null;
}

describe("Plugin page tab renders without loading the page body", () => {
  it("tab appears with the correct label and the lazySlot loader is NOT called; navigating to the page calls the loader", async () => {
    // Build a lazySlot with a spy loader that returns a real component.
    const PageBody = (() => (
      <div data-testid="favourites-body">Favourites loaded</div>
    )) as ComponentType<Record<string, unknown>>;

    const loaderSpy = vi.fn(async () => ({ default: PageBody }));
    const brandedBody = lazySlot(loaderSpy);

    // Register the page contribution with the branded lazySlot body.
    contributionRegistry.provide(`page:${PAGE}`, {
      pluginId: PLUGIN,
      component: brandedBody,
      mode: "page",
      nav: {
        scope: "repository-tabs",
        label: "Favourites",
        icon: "StarIcon",
        priority: 80,
      },
      keepAlive: false,
      pageId: PAGE,
    });
    registerPluginBridge(PLUGIN, makeSyntheticBridge(PLUGIN));

    const store = configureStore({
      reducer: { pluginContributions: pluginContributionsReducer },
    });

    // Render at the branches path — NOT the favourites page path.
    // The tab strip should paint the Favourites tab from nav metadata
    // without ever touching the page body loader.
    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={[BRANCHES_PATH]}>
          <PluginPageHost>
            <NavigatorCapture />
            <TabStrip />
            <Routes>
              <Route
                path="/repository/:repositoryId/branches"
                element={
                  <div data-testid="branches-page">branches content</div>
                }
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

    // Flush microtask for the contribution registry's coalesced notification.
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });

    // ASSERTION 1: The Favourites tab appears in the tab strip with the
    // correct label — painted from nav metadata, not from the page body.
    const tabs = screen.getAllByRole("tab");
    const favouritesTab = tabs.find((t) =>
      t.textContent?.includes("Favourites")
    );
    expect(favouritesTab).toBeTruthy();

    // ASSERTION 2: The loader spy has NOT been called. The tab chrome
    // was painted entirely from the contribution registry's nav metadata.
    expect(loaderSpy).not.toHaveBeenCalled();

    // Now navigate to the Favourites page.
    await act(async () => {
      navigateRef?.(FAVOURITES_PATH);
    });

    // ASSERTION 3: After navigation, the loader IS called and the body renders.
    await waitFor(() => {
      expect(loaderSpy).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(screen.getByTestId("favourites-body")).toBeTruthy();
    });
    expect(screen.getByTestId("favourites-body").textContent).toBe(
      "Favourites loaded"
    );
  });
});
