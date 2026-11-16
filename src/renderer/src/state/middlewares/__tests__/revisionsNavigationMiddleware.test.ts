// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Tests for revisionsNavigationMiddleware — the nav-away leg of revision
// history cancellation. Exercises the real read registry rather than mocking
// cancelReads, so the background/repository predicate is covered too.
//
// @vitest-environment jsdom

import {
  cancelReads,
  registerCancellableRead,
  type ReadSurface,
} from "@renderer/utils/loreReadCancellation";
import { LOCATION_CHANGE } from "redux-first-history";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { lastLoadedRepositorySelector } from "../../selectors/lastLoadedRepositorySelector";
import { revisionsNavigationMiddleware } from "../revisionsNavigationMiddleware";

import type { SliceRepository } from "../../slices/repositoriesSlice";
import type { AppDispatch, RootState } from "../../store";
import type { MiddlewareAPI } from "@reduxjs/toolkit";

vi.mock("../../selectors/lastLoadedRepositorySelector", () => ({
  lastLoadedRepositorySelector: vi.fn(),
}));

const REVISIONS_PATH = "/repository/repo-1/revisions";
const FILES_PATH = "/repository/repo-1/files/main";
const BRANCHES_PATH = "/repository/repo-1/branches";

const activeRepo = {
  id: "repo-1",
  repositoryPath: "/repo",
} as unknown as SliceRepository;

const setup = () => {
  let pathname = "";
  const storeApi = {
    dispatch: vi.fn(),
    getState: () =>
      ({ router: { location: { pathname } } }) as unknown as RootState,
  } as unknown as MiddlewareAPI<AppDispatch, RootState>;

  const invoke = revisionsNavigationMiddleware(storeApi)(vi.fn());

  const navigateTo = (next: string) => {
    pathname = next;
    invoke({ type: LOCATION_CHANGE });
  };

  return { navigateTo, invoke };
};

const register = (
  surface: ReadSurface | undefined,
  repositoryPath = "/repo"
) => {
  const abort = vi.fn();
  registerCancellableRead("revisionHistory", {
    abort,
    repositoryPath,
    surface,
  });
  return abort;
};

// A fetch the Revisions page started — the only kind this trigger may cancel.
const registerPageRead = (repositoryPath?: string) =>
  register("revisionsPage", repositoryPath);

// Everything else sharing the domain: post-write background refreshes and
// plugin reads driven from the Branches tab / plugin pages.
const registerUnscopedRead = (repositoryPath?: string) =>
  register(undefined, repositoryPath);

beforeEach(() => {
  vi.mocked(lastLoadedRepositorySelector).mockReturnValue(activeRepo);
  // Module-level registry: drop anything a previous test left registered.
  cancelReads("revisionHistory");
});

describe("revisionsNavigationMiddleware", () => {
  it("cancels the page's own reads when leaving the Revisions page", () => {
    const { navigateTo } = setup();
    navigateTo(REVISIONS_PATH);

    const abort = registerPageRead();
    navigateTo(FILES_PATH);

    expect(abort).toHaveBeenCalledOnce();
  });

  it("spares background refreshes so a just-committed revision still lands", () => {
    const { navigateTo } = setup();
    navigateTo(REVISIONS_PATH);

    const pageRead = registerPageRead();
    const backgroundRead = registerUnscopedRead();
    navigateTo(FILES_PATH);

    expect(pageRead).toHaveBeenCalledOnce();
    expect(backgroundRead).not.toHaveBeenCalled();
  });

  // The Branch Explorer is the Branches tab's default view and shares this
  // domain, so a read of its can be in flight while the user visits Revisions.
  // Opting in by surface is what keeps it out of range.
  it("leaves a plugin's reads alone", () => {
    const { navigateTo } = setup();
    navigateTo(REVISIONS_PATH);

    const pluginRead = registerUnscopedRead();
    navigateTo(BRANCHES_PATH);

    expect(pluginRead).not.toHaveBeenCalled();
  });

  it("leaves another repository's reads alone", () => {
    const { navigateTo } = setup();
    navigateTo(REVISIONS_PATH);

    const otherRepoRead = registerPageRead("/other-repo");
    navigateTo(FILES_PATH);

    expect(otherRepoRead).not.toHaveBeenCalled();
  });

  it("does not cancel the fetches a visit to the page just started", () => {
    const { navigateTo } = setup();
    navigateTo(FILES_PATH);

    const abort = registerPageRead();
    navigateTo(REVISIONS_PATH);

    expect(abort).not.toHaveBeenCalled();
  });

  it("does not re-cancel on navigations after the page was left", () => {
    const { navigateTo } = setup();
    navigateTo(REVISIONS_PATH);
    navigateTo(FILES_PATH);

    // A background refresh outlives the page; a later unrelated navigation
    // must not reach it.
    const laterRead = registerPageRead();
    navigateTo(BRANCHES_PATH);

    expect(laterRead).not.toHaveBeenCalled();
  });

  it("cancels again on a second visit-then-leave", () => {
    const { navigateTo } = setup();
    navigateTo(REVISIONS_PATH);
    navigateTo(FILES_PATH);
    navigateTo(REVISIONS_PATH);

    const secondVisitRead = registerPageRead();
    navigateTo(FILES_PATH);

    expect(secondVisitRead).toHaveBeenCalledOnce();
  });

  it("stays out of the way when no repository is active", () => {
    vi.mocked(lastLoadedRepositorySelector).mockReturnValue(undefined);
    const { navigateTo } = setup();
    navigateTo(REVISIONS_PATH);

    const abort = registerPageRead();
    navigateTo(FILES_PATH);

    expect(abort).not.toHaveBeenCalled();
  });

  it("ignores actions that are not navigations", () => {
    const { navigateTo, invoke } = setup();
    navigateTo(REVISIONS_PATH);

    const abort = registerPageRead();
    invoke({ type: "lore/revisionHistory/fulfilled" });

    expect(abort).not.toHaveBeenCalled();
  });
});
