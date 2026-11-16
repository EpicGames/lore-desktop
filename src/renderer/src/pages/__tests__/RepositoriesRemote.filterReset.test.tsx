// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// @vitest-environment jsdom

import { act, render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { FilterType } from "@renderer/components/RepositoriesSidebar";
import type { ReactNode } from "react";

const state = vi.hoisted(() => ({
  showOrgAndPersonalSections: true,
}));

const sidebarProps = vi.hoisted(() => ({
  current: null as {
    selectedFilter: FilterType;
    onFilterChange: (filter: FilterType) => void;
  } | null,
}));

const dispatchMock = () => ({
  unwrap: () => new Promise<never>(() => {}),
  abort: () => {},
  finally: () => {},
});

vi.mock("@renderer/state/hooks", () => ({
  useAppDispatch: () => dispatchMock,
  useAppSelector: (selector: (s: unknown) => unknown) =>
    selector({
      // Non-empty so it never falls into the isLoading branch (which never
      // resolves here) and the sidebar keeps rendering.
      servers: {
        repositoriesCache: {
          "lores://server-a": [{ id: "1", name: "acme-repo", orgName: "acme" }],
        },
      },
      repositories: { currentUserOrgName: null, list: {} },
      clone: { inFlight: {} },
      global: { showOrgAndPersonalSections: state.showOrgAndPersonalSections },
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
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@epicgames/eds-react", () => ({
  Button: ({ children }: { children?: ReactNode }) => children ?? null,
  PlusIcon: () => null,
  ProgressIndicator: () => null,
  Text: ({ children }: { children?: ReactNode }) => children ?? null,
}));
vi.mock("@renderer/components/RepositoriesSidebar", () => ({
  RepositoriesSidebar: (props: {
    selectedFilter: FilterType;
    onFilterChange: (filter: FilterType) => void;
  }) => {
    sidebarProps.current = props;
    return null;
  },
}));
vi.mock("@renderer/layouts/CenteredContentLayout", () => ({
  CenteredContentLayout: ({ children }: { children?: ReactNode }) =>
    children ?? null,
}));
vi.mock(
  "@renderer/components/connected/RepositoriesRemoteActionsConnected",
  () => ({
    RepositoriesRemoteActionsConnected: () => null,
  })
);

const { RepositoriesRemote } = await import("../RepositoriesRemote");

beforeEach(() => {
  state.showOrgAndPersonalSections = true;
  sidebarProps.current = null;
});

describe("RepositoriesRemote — Org/Personal filter reset", () => {
  it("drops an org filter to All once the supplying plugin goes away", () => {
    const { rerender } = render(<RepositoriesRemote />);

    act(() => {
      sidebarProps.current!.onFilterChange({ orgName: "acme" });
    });
    expect(sidebarProps.current?.selectedFilter).toEqual({ orgName: "acme" });

    state.showOrgAndPersonalSections = false;
    rerender(<RepositoriesRemote />);

    expect(sidebarProps.current?.selectedFilter).toBe("all");
  });

  it("drops a personal filter to All once the supplying plugin goes away", () => {
    const { rerender } = render(<RepositoriesRemote />);

    act(() => {
      sidebarProps.current!.onFilterChange("personal");
    });
    expect(sidebarProps.current?.selectedFilter).toBe("personal");

    state.showOrgAndPersonalSections = false;
    rerender(<RepositoriesRemote />);

    expect(sidebarProps.current?.selectedFilter).toBe("all");
  });

  it("preserves a Favorites filter when the sections disappear", () => {
    const { rerender } = render(<RepositoriesRemote />);

    act(() => {
      sidebarProps.current!.onFilterChange("favorites");
    });
    expect(sidebarProps.current?.selectedFilter).toBe("favorites");

    state.showOrgAndPersonalSections = false;
    rerender(<RepositoriesRemote />);

    expect(sidebarProps.current?.selectedFilter).toBe("favorites");
  });
});
