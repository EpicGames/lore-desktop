// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// @vitest-environment jsdom

import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { SliceRepository } from "@renderer/state/slices/repositoriesSlice";
import type { ReactNode } from "react";

const state = vi.hoisted(() => ({
  cachedRepos: [
    { id: "1", name: "Fortuna" },
    { id: "2", name: "fortress-tools" },
    { id: "3", name: "docs" },
  ] as unknown[],
}));

const actionsProps = vi.hoisted(() => ({
  current: null as {
    filteredRepos: SliceRepository[];
    emptyTitle?: string;
    searchValue: string;
    onSearchClear: () => void;
  } | null,
}));

const dispatchMock = vi.hoisted(() => () => ({
  unwrap: () => new Promise<never>(() => {}),
  abort: () => {},
  finally: () => {},
}));

vi.mock("@renderer/state/hooks", () => ({
  useAppDispatch: () => dispatchMock,
  useAppSelector: (selector: (s: unknown) => unknown) =>
    selector({
      servers: { repositoriesCache: { "lores://server-a": state.cachedRepos } },
      repositories: { currentUserOrgName: null, list: {} },
      clone: { inFlight: {} },
      global: { showOrgAndPersonalSections: false },
      orgs: { organizations: null, currentUserOrgName: null },
    }),
}));

vi.mock("@renderer/state/actions/loreResolveRemoteRepositoryCreators", () => ({
  loreResolveRemoteRepositoryCreators: vi.fn(() => ({ type: "resolve" })),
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
  useTranslation: () => ({
    t: (key: string, opts?: { query?: string }) =>
      opts?.query ? `${key}:${opts.query}` : key,
  }),
}));
vi.mock("@epicgames/eds-react", () => ({
  Button: ({ children }: { children?: ReactNode }) => children ?? null,
  PlusIcon: () => null,
  ProgressIndicator: () => null,
  Text: ({ children }: { children?: ReactNode }) => children ?? null,
}));
vi.mock("@renderer/components/RepositoriesSidebar", () => ({
  RepositoriesSidebar: () => null,
}));
vi.mock("@renderer/layouts/CenteredContentLayout", () => ({
  CenteredContentLayout: ({ children }: { children?: ReactNode }) =>
    children ?? null,
}));

// Stands in for the header + table: drives the same props the real SearchInput
// is bound to, and captures what the table would render.
vi.mock(
  "@renderer/components/connected/RepositoriesRemoteActionsConnected",
  () => ({
    RepositoriesRemoteActionsConnected: (props: {
      filteredRepos: SliceRepository[];
      emptyTitle?: string;
      searchValue: string;
      onSearchChange: (value: string) => void;
      onSearchClear: () => void;
    }) => {
      actionsProps.current = props;
      return (
        <>
          <input
            aria-label="search"
            value={props.searchValue}
            onChange={(e) => props.onSearchChange(e.target.value)}
          />
          <button onClick={props.onSearchClear}>clear</button>
        </>
      );
    },
  })
);

const { RepositoriesRemote } = await import("../RepositoriesRemote");

const type = (value: string) =>
  act(() => {
    fireEvent.change(screen.getByLabelText("search"), { target: { value } });
  });

const listedNames = () =>
  actionsProps.current?.filteredRepos.map((r) => r.repositoryName);

beforeEach(() => {
  vi.useFakeTimers();
  actionsProps.current = null;
});

afterEach(() => {
  vi.useRealTimers();
});

describe("RepositoriesRemote — repository search", () => {
  it("narrows the listed repositories once the debounce elapses", () => {
    render(<RepositoriesRemote />);
    expect(listedNames()).toEqual(["Fortuna", "fortress-tools", "docs"]);

    type("fort");
    expect(actionsProps.current?.searchValue).toBe("fort");
    expect(listedNames()).toHaveLength(3);

    act(() => vi.advanceTimersByTime(300));

    expect(listedNames()).toEqual(["Fortuna", "fortress-tools"]);
  });

  it("shows a no-matches empty state naming the query", () => {
    render(<RepositoriesRemote />);

    type("zzz");
    act(() => vi.advanceTimersByTime(300));

    expect(listedNames()).toEqual([]);
    expect(actionsProps.current?.emptyTitle).toBe(
      "repositories.search.noResults:zzz"
    );
  });

  it("restores the list the moment the clear button is pressed", () => {
    render(<RepositoriesRemote />);

    type("docs");
    act(() => vi.advanceTimersByTime(300));
    expect(listedNames()).toEqual(["docs"]);

    act(() => {
      fireEvent.click(screen.getByText("clear"));
    });

    expect(actionsProps.current?.searchValue).toBe("");
    expect(listedNames()).toEqual(["Fortuna", "fortress-tools", "docs"]);
  });

  it("restores the full list and the default empty state when cleared", () => {
    render(<RepositoriesRemote />);

    type("docs");
    act(() => vi.advanceTimersByTime(300));
    expect(listedNames()).toEqual(["docs"]);

    type("");
    act(() => vi.advanceTimersByTime(300));

    expect(listedNames()).toEqual(["Fortuna", "fortress-tools", "docs"]);
    expect(actionsProps.current?.emptyTitle).toBeUndefined();
  });
});
