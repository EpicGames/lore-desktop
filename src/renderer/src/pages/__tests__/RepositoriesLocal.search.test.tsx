// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// @vitest-environment jsdom

import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { SliceRepository } from "@renderer/state/slices/repositoriesSlice";
import type { ReactNode } from "react";

const defaultList = {
  a: { id: "1", repositoryName: "Fortuna", repositoryPath: "/repos/a" },
  b: { id: "2", repositoryName: "fortress-tools", repositoryPath: "/repos/b" },
  c: { id: "3", repositoryName: "docs", repositoryPath: "/repos/c" },
};

const state = vi.hoisted(() => ({ list: {} as Record<string, unknown> }));

const actionsProps = vi.hoisted(() => ({
  current: null as {
    filteredRepos: SliceRepository[];
    emptyTitle?: string;
    searchValue: string;
    onSearchClear: () => void;
  } | null,
}));

vi.mock("@renderer/state/hooks", () => ({
  useAppDispatch: () => () => {},
  useAppSelector: (selector: (s: unknown) => unknown) =>
    selector({
      repositories: { list: state.list, currentUserOrgName: null },
      clone: { inFlight: {} },
      global: { showOrgAndPersonalSections: false },
      orgs: { organizations: null, currentUserOrgName: null },
    }),
}));
vi.mock("@renderer/state/selectors/personalNamespacesSelector", () => ({
  selectKnownPersonalNamespaces: () => [],
}));
vi.mock("redux-first-history", () => ({
  push: vi.fn(() => ({ type: "push" })),
}));
vi.mock("react-router-dom", () => ({
  useParams: () => ({}),
  useSearchParams: () => [new URLSearchParams(), vi.fn()],
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: { query?: string }) =>
      opts?.query ? `${key}:${opts.query}` : key,
  }),
}));
vi.mock("@renderer/components/RepositoriesSidebar", () => ({
  RepositoriesSidebar: () => null,
}));
vi.mock("@renderer/layouts/CenteredContentLayout", () => ({
  CenteredContentLayout: ({ children }: { children?: ReactNode }) =>
    children ?? null,
}));
vi.mock("@renderer/components/connected/LandingActionsConnected", () => ({
  LandingActionsConnected: () => null,
}));

// Stands in for the header + table: drives the same props the real SearchInput
// is bound to, and captures what the table would render.
vi.mock(
  "@renderer/components/connected/RepositoriesLocalActionsConnected",
  () => ({
    RepositoriesLocalActionsConnected: (props: {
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

const { RepositoriesLocal } = await import("../RepositoriesLocal");

const type = (value: string) =>
  act(() => {
    fireEvent.change(screen.getByLabelText("search"), { target: { value } });
  });

const listedNames = () =>
  actionsProps.current?.filteredRepos.map((r) => r.repositoryName);

beforeEach(() => {
  vi.useFakeTimers();
  actionsProps.current = null;
  state.list = { ...defaultList };
});

afterEach(() => {
  vi.useRealTimers();
});

describe("RepositoriesLocal — repository search", () => {
  it("narrows the listed repositories once the debounce elapses", () => {
    render(<RepositoriesLocal />);
    expect(listedNames()).toEqual(["Fortuna", "fortress-tools", "docs"]);

    type("fort");
    expect(actionsProps.current?.searchValue).toBe("fort");
    expect(listedNames()).toHaveLength(3);

    act(() => vi.advanceTimersByTime(300));

    expect(listedNames()).toEqual(["Fortuna", "fortress-tools"]);
  });

  it("shows a no-matches empty state naming the query", () => {
    render(<RepositoriesLocal />);

    type("zzz");
    act(() => vi.advanceTimersByTime(300));

    expect(listedNames()).toEqual([]);
    expect(actionsProps.current?.emptyTitle).toBe(
      "repositories.search.noResults:zzz"
    );
  });

  it("restores the list the moment the clear button is pressed", () => {
    render(<RepositoriesLocal />);

    type("docs");
    act(() => vi.advanceTimersByTime(300));
    expect(listedNames()).toEqual(["docs"]);

    act(() => {
      fireEvent.click(screen.getByText("clear"));
    });

    expect(actionsProps.current?.searchValue).toBe("");
    expect(listedNames()).toEqual(["Fortuna", "fortress-tools", "docs"]);
    expect(actionsProps.current?.emptyTitle).toBeUndefined();
  });

  it("shows no search box when there are no local repositories at all", () => {
    state.list = {};
    render(<RepositoriesLocal />);

    expect(screen.queryByLabelText("search")).toBeNull();
  });
});
