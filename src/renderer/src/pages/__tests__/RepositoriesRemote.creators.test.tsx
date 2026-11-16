// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// The creator-resolution burst must survive a same-server list change.
//
// The thunk keeps one in-flight resolve per server. React runs an effect's
// cleanup before its replacement, so aborting on a cachedRepos change cancels
// the burst while the replacement dispatch still sees the in-flight entry and
// returns early — the entry then clears with nothing left to retry, losing
// every creator for the visit. Reachable from the mount path alone (the initial
// list fetch landing over a persisted cache), plus refresh, create and
// favourite toggle.
//
// The component also must not re-dispatch while a resolve is in flight: the
// dispatch would be deduplicated by the thunk, but its returned handle would
// overwrite the live one, so unmount would abort the no-op instead of the
// burst. The held handle is cleared when it settles, letting the next list
// change (including the burst's own completion writing creators back into the
// cache) start a fresh resolve.
//
// @vitest-environment jsdom

import { loreResolveRemoteRepositoryCreators } from "@renderer/state/actions/loreResolveRemoteRepositoryCreators";
import { act, render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ReactNode } from "react";

const state = vi.hoisted(() => ({
  cachedRepos: null as unknown[] | null,
  serverUrl: "lores://server-a",
}));

const abortSpy = vi.hoisted(() => ({ calls: [] as string[] }));

// Settlement of each resolve handle is test-controlled so a test can pick
// whether the previous resolve is still in flight when the list changes.
const resolveSettlers = vi.hoisted(() => ({ calls: [] as (() => void)[] }));

// One stable dispatch, as react-redux gives the real component. A fresh
// closure per render would make `dispatch` an unstable effect dep and re-run
// the effects every render, masking which change actually triggers an abort.
const dispatchMock = vi.hoisted(() => (action: unknown) => {
  // The resolve thunk's dispatch returns a promise-like handle whose abort we
  // track and whose settlement the test controls.
  if ((action as { __resolveFor?: string })?.__resolveFor) {
    const url = (action as { __resolveFor: string }).__resolveFor;
    let settle!: () => void;
    const promise = new Promise<void>((resolve) => {
      settle = resolve;
    });
    resolveSettlers.calls.push(settle);
    return Object.assign(promise, {
      abort: () => abortSpy.calls.push(url),
    });
  }
  // The list fetch never settles here: resolving it would set loading state
  // outside act() and says nothing about the behaviour under test.
  return { unwrap: () => new Promise<never>(() => {}), abort: () => {} };
});

vi.mock("@renderer/state/hooks", () => ({
  useAppDispatch: () => dispatchMock,
  useAppSelector: (selector: (s: unknown) => unknown) =>
    selector({
      servers: { repositoriesCache: { [state.serverUrl]: state.cachedRepos } },
      repositories: { currentUserOrgName: null, list: {} },
      clone: { inFlight: {} },
      global: { showOrgAndPersonalSections: false },
      orgs: { organizations: null, currentUserOrgName: null },
    }),
}));

vi.mock("@renderer/state/actions/loreResolveRemoteRepositoryCreators", () => ({
  loreResolveRemoteRepositoryCreators: vi.fn(
    ({ serverUrl }: { serverUrl: string }) => ({ __resolveFor: serverUrl })
  ),
}));

vi.mock("@renderer/state/actions/loreRepositoryList", () => ({
  loreRepositoryList: vi.fn(() => ({ type: "lore/repositoryList/mock" })),
}));

vi.mock("@renderer/state/selectors/personalNamespacesSelector", () => ({
  selectKnownPersonalNamespaces: () => [],
}));
vi.mock("@renderer/state/selectors/remoteServersSelector", () => ({
  selectRemoteServers: () => [{ name: "server-a", url: "lores://server-a" }],
}));
vi.mock("@renderer/state/slices/serversSlice", () => ({
  cacheRepositories: vi.fn(() => ({ type: "servers/cacheRepositories" })),
}));
vi.mock("redux-first-history", () => ({
  push: vi.fn(() => ({ type: "push" })),
}));
vi.mock("react-router-dom", () => ({
  useParams: () => ({ remoteName: "server-a" }),
  useOutletContext: () => ({}),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));
vi.mock("@epicgames/eds-react", () => ({
  Button: ({ children }: { children?: ReactNode }) => children ?? null,
  PlusIcon: () => null,
  ProgressIndicator: () => null,
  Text: ({ children }: { children?: ReactNode }) => children ?? null,
}));
vi.mock(
  "@renderer/components/connected/RepositoriesRemoteActionsConnected",
  () => ({
    RepositoriesRemoteActionsConnected: () => null,
  })
);
vi.mock("@renderer/components/RepositoriesSidebar", () => ({
  RepositoriesSidebar: () => null,
}));
vi.mock("@renderer/layouts/CenteredContentLayout", () => ({
  CenteredContentLayout: ({ children }: { children?: ReactNode }) =>
    children ?? null,
}));
vi.mock("../repositoriesShared", () => ({
  layoutStyle: {},
  mainStyle: {},
  pageStyle: {},
  useRepositoriesFilter: (repos: unknown[]) => ({
    selectedFilter: "all",
    setSelectedFilter: () => {},
    filteredRepos: repos,
  }),
  useRepositoriesSearch: (repos: unknown[]) => ({
    searchValue: "",
    searchQuery: "",
    handleSearchChange: () => {},
    handleSearchClear: () => {},
    searchedRepos: repos,
  }),
  useRepositoriesEmptyTitle: () => undefined,
}));

const { RepositoriesRemote } = await import("../RepositoriesRemote");

beforeEach(() => {
  vi.clearAllMocks();
  abortSpy.calls = [];
  resolveSettlers.calls = [];
  state.serverUrl = "lores://server-a";
  state.cachedRepos = [{ id: "r1", name: "one" }];
});

describe("RepositoriesRemote — creator resolution lifecycle", () => {
  it("does not abort or re-dispatch while the resolve is in flight and the same server's list changes", () => {
    const { rerender } = render(<RepositoriesRemote />);
    expect(
      vi.mocked(loreResolveRemoteRepositoryCreators).mock.calls.length
    ).toBe(1);

    // A refresh replaces the cached array (new identity, same server).
    state.cachedRepos = [
      { id: "r1", name: "one" },
      { id: "r2", name: "two" },
    ];
    rerender(<RepositoriesRemote />);

    expect(abortSpy.calls).toEqual([]);
    // Not re-dispatched: the thunk would deduplicate it anyway, and its handle
    // would overwrite the live one — unmount would then abort a no-op instead
    // of the burst.
    expect(
      vi.mocked(loreResolveRemoteRepositoryCreators).mock.calls.length
    ).toBe(1);
  });

  it("re-dispatches on a list change after the previous resolve settled", async () => {
    const { rerender } = render(<RepositoriesRemote />);
    expect(resolveSettlers.calls.length).toBe(1);

    // Settle the first resolve; its .finally clears the held handle.
    await act(async () => resolveSettlers.calls[0]());

    // This is what lets repos a refresh added while the burst was running get
    // resolved: the burst's completion writes creators back into the cache,
    // producing exactly this list change.
    state.cachedRepos = [
      { id: "r1", name: "one" },
      { id: "r2", name: "two" },
    ];
    rerender(<RepositoriesRemote />);

    expect(abortSpy.calls).toEqual([]);
    expect(
      vi.mocked(loreResolveRemoteRepositoryCreators).mock.calls.length
    ).toBe(2);
  });

  it("aborts the resolve on unmount", () => {
    const { unmount } = render(<RepositoriesRemote />);
    unmount();

    expect(abortSpy.calls).toEqual(["lores://server-a"]);
  });
});
