// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Tests for pluginPageActivationMiddleware — the single lifecycle signal that
// replaced the Branch Explorer's IntersectionObserver plus its delayed
// cancellation sweep. Exercises the real read registry rather than mocking it,
// so scope refusal is covered end to end.
//
// @vitest-environment jsdom

import {
  __resetPluginPageActivationForTests,
  getActivePluginPage,
  isPluginPageActive,
} from "@renderer/plugins/pluginPageActivation";
import {
  __resetReadScopesForTests,
  isReadScopeOpen,
  registerCancellableRead,
} from "@renderer/utils/loreReadCancellation";
import { LOCATION_CHANGE } from "redux-first-history";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  BRANCH_EXPLORER_PAGE_KEY,
  pluginPageActivationMiddleware,
} from "../pluginPageActivationMiddleware";

import type { AppDispatch, RootState } from "../../store";
import type { MiddlewareAPI } from "@reduxjs/toolkit";

const EXPLORER_PATH = "/repository/repo-1/page/%40lore%2Fbranch-explorer/main";
const EXPLORER_SETTINGS_PATH =
  "/repository/repo-1/page/%40lore%2Fbranch-explorer/settings";
const OTHER_PLUGIN_PATH = "/repository/repo-1/page/%40acme%2Fother/main";
const REVISIONS_PATH = "/repository/repo-1/revisions";

const setup = () => {
  let pathname = "";
  const storeApi = {
    dispatch: vi.fn(),
    getState: () =>
      ({ router: { location: { pathname } } }) as unknown as RootState,
  } as unknown as MiddlewareAPI<AppDispatch, RootState>;

  const invoke = pluginPageActivationMiddleware(storeApi)(vi.fn());

  return (next: string) => {
    pathname = next;
    invoke({ type: LOCATION_CHANGE });
  };
};

// A Branch Explorer graph walk, as the cohort batcher and the plugin domain
// both register it.
const registerGraphRead = () => {
  const abort = vi.fn();
  const unregister = registerCancellableRead("revisionHistory", {
    abort,
    repositoryPath: "/repo",
    surface: "branchExplorer",
  });
  return { abort, unregister };
};

afterEach(() => {
  __resetReadScopesForTests();
  __resetPluginPageActivationForTests();
});

describe("pluginPageActivationMiddleware — activation signal", () => {
  it("publishes the active plugin page, and null for non-plugin routes", () => {
    const navigateTo = setup();

    navigateTo(EXPLORER_PATH);
    expect(getActivePluginPage()).toBe(BRANCH_EXPLORER_PAGE_KEY);
    expect(isPluginPageActive(BRANCH_EXPLORER_PAGE_KEY)).toBe(true);

    navigateTo(REVISIONS_PATH);
    expect(getActivePluginPage()).toBeNull();
    expect(isPluginPageActive(BRANCH_EXPLORER_PAGE_KEY)).toBe(false);
  });

  it("treats another plugin's page, and a non-main explorer page, as not active", () => {
    const navigateTo = setup();

    navigateTo(OTHER_PLUGIN_PATH);
    expect(isPluginPageActive(BRANCH_EXPLORER_PAGE_KEY)).toBe(false);

    navigateTo(EXPLORER_SETTINGS_PATH);
    expect(isPluginPageActive(BRANCH_EXPLORER_PAGE_KEY)).toBe(false);
  });
});

describe("pluginPageActivationMiddleware — read scope", () => {
  it("cancels in-flight graph reads on nav-away", () => {
    const navigateTo = setup();
    navigateTo(EXPLORER_PATH);
    const read = registerGraphRead();

    navigateTo(REVISIONS_PATH);

    expect(isReadScopeOpen("branchExplorer")).toBe(false);
    expect(read.abort).toHaveBeenCalledTimes(1);
  });

  // The whole point of the scope: a read born in the gap between navigation
  // and the page's effects unwinding is refused, so no second timed sweep is
  // needed to chase it.
  it("refuses a graph read that arrives after nav-away", () => {
    const navigateTo = setup();
    navigateTo(EXPLORER_PATH);
    navigateTo(REVISIONS_PATH);

    const late = registerGraphRead();

    expect(late.unregister).toBeNull();
  });

  it("admits graph reads again on return", () => {
    const navigateTo = setup();
    navigateTo(EXPLORER_PATH);
    navigateTo(REVISIONS_PATH);
    navigateTo(EXPLORER_PATH);

    const read = registerGraphRead();

    expect(read.unregister).not.toBeNull();
    expect(read.abort).not.toHaveBeenCalled();
    expect(isReadScopeOpen("branchExplorer")).toBe(true);
  });

  it("leaves reads from other surfaces alone", () => {
    const navigateTo = setup();
    navigateTo(EXPLORER_PATH);
    const abort = vi.fn();
    registerCancellableRead("revisionHistory", {
      abort,
      repositoryPath: "/repo",
      surface: "revisionsPage",
    });

    navigateTo(REVISIONS_PATH);

    expect(abort).not.toHaveBeenCalled();
  });

  // Re-entering the same page must not look like a departure.
  it("does nothing when the location changes but the active page does not", () => {
    const navigateTo = setup();
    navigateTo(EXPLORER_PATH);
    const read = registerGraphRead();

    navigateTo(EXPLORER_PATH);

    expect(read.abort).not.toHaveBeenCalled();
    expect(isReadScopeOpen("branchExplorer")).toBe(true);
  });
});

describe("pluginPageActivationMiddleware — scope close", () => {
  it("closes the scope when the first location is not the graph", () => {
    const navigateTo = setup();

    navigateTo(REVISIONS_PATH);

    expect(isReadScopeOpen("branchExplorer")).toBe(false);
  });

  // Only a departure from the graph has anything to stop.
  it("keeps the scope closed across unrelated navigation", () => {
    const navigateTo = setup();
    navigateTo(EXPLORER_PATH);
    navigateTo(REVISIONS_PATH);
    const read = registerGraphRead();

    navigateTo("/repository/repo-1/settings");

    expect(read.unregister).toBeNull();
    expect(isReadScopeOpen("branchExplorer")).toBe(false);
  });
});
