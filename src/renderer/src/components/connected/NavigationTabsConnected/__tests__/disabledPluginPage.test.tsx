// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { configureStore } from "@reduxjs/toolkit";
import { __resetContributionRegistryForTests } from "@renderer/plugins/contributionRegistry";
import pluginContributionsReducer from "@renderer/state/slices/pluginContributionsSlice";
import pluginsScreenReducer, {
  setPluginRecords,
} from "@renderer/state/slices/pluginsScreenSlice";
import repositoriesReducer from "@renderer/state/slices/repositoriesSlice";
import {
  buildBranchesUrl,
  buildPluginPageUrl,
} from "@renderer/utils/urlHelpers";
import { render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { NavigationTabsConnected } from "../NavigationTabsConnected";

import type { PluginRecord } from "@shared/plugins/pluginRecord";

vi.mock("electron-log", () => {
  const fns = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };
  return { default: fns, ...fns };
});

const REPO = "repo-1";
const PLUGIN = "@lore/branch-explorer";
const BRANCHES_PATH = buildBranchesUrl(REPO);
const EXPLORER_PATH = buildPluginPageUrl(REPO, PLUGIN, "main");

function record(userDisabled: boolean): PluginRecord {
  return {
    id: PLUGIN,
    version: "0.1.0",
    source: "builtin" as PluginRecord["source"],
    userDisabled,
    phase: null,
    hasReadme: false,
    needsRestart: false,
  };
}

function setup(initialPath: string, records: PluginRecord[]) {
  const store = configureStore({
    reducer: {
      repositories: repositoriesReducer,
      pluginsScreen: pluginsScreenReducer,
      pluginContributions: pluginContributionsReducer,
    },
    preloadedState: {
      repositories: {
        list: { [REPO]: { id: REPO, statusRevision: { branchName: "main" } } },
        lastLoadedRepositoryHash: REPO,
        repositoryLoadError: null,
        currentUserOrgName: null,
        repoLastUpdated: {},
      },
    } as never,
  });
  if (records.length > 0) {
    store.dispatch(setPluginRecords(records));
  }

  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[initialPath]}>
        <NavigationTabsConnected />
        <Probe />
      </MemoryRouter>
    </Provider>
  );
  return store;
}

function Probe() {
  return <span data-testid="pathname">{useLocation().pathname}</span>;
}

const pathname = () => screen.getByTestId("pathname").textContent;

beforeEach(() => {
  __resetContributionRegistryForTests();
  (window as unknown as { electron: unknown }).electron = {
    ipcRenderer: {
      invoke: vi.fn(async () => undefined),
      on: vi.fn(() => () => {}),
      send: vi.fn(),
      off: vi.fn(),
    },
  };
});

afterEach(() => {
  __resetContributionRegistryForTests();
});

describe("NavigationTabsConnected — open page of a disabled plugin", () => {
  it("returns to the Branches tab", () => {
    setup(EXPLORER_PATH, [record(true)]);
    expect(pathname()).toBe(BRANCHES_PATH);
  });

  it("stays put while the plugin is still enabled", () => {
    setup(EXPLORER_PATH, [record(false)]);
    expect(pathname()).toBe(EXPLORER_PATH);
  });

  it("stays put when no plugin snapshot has arrived yet", () => {
    setup(EXPLORER_PATH, []);
    expect(pathname()).toBe(EXPLORER_PATH);
  });

  it("leaves non-plugin routes alone", () => {
    setup(BRANCHES_PATH, [record(true)]);
    expect(pathname()).toBe(BRANCHES_PATH);
  });
});
