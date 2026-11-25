// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// @vitest-environment jsdom

import { loreRepositoryList } from "@renderer/state/actions/loreRepositoryList";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ReactNode } from "react";

const listResult = vi.hoisted(() => ({
  current: (): Promise<unknown> => new Promise<never>(() => {}),
}));

const dispatchMock = () => ({
  unwrap: () => listResult.current(),
  abort: () => {},
  finally: () => {},
});

vi.mock("@renderer/state/hooks", () => ({
  useAppDispatch: () => dispatchMock,
  useAppSelector: (selector: (s: unknown) => unknown) =>
    selector({
      // Empty, so a failure renders the full-page error state.
      servers: { repositoriesCache: {} },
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
  selectRemoteServers: () => [
    { name: "Production", url: "lore://prod.example.net" },
  ],
}));
vi.mock("@renderer/state/slices/serversSlice", () => ({
  cacheRepositories: vi.fn(() => ({ type: "servers/cacheRepositories" })),
}));
vi.mock("redux-first-history", () => ({
  push: vi.fn(() => ({ type: "push" })),
}));
vi.mock("react-router-dom", () => ({
  useParams: () => ({ remoteName: "Production" }),
  useOutletContext: () => ({}),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) =>
      options ? `${key} ${JSON.stringify(options)}` : key,
  }),
}));
vi.mock("@epicgames/eds-react", () => ({
  Button: ({
    children,
    onClick,
  }: {
    children?: ReactNode;
    onClick?: () => void;
  }) => <button onClick={onClick}>{children}</button>,
  PlusIcon: () => null,
  ProgressIndicator: ({ label }: { label: string }) => <div>{label}</div>,
  Text: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@renderer/components/RepositoriesSidebar", () => ({
  RepositoriesSidebar: () => null,
}));
vi.mock("@renderer/layouts/CenteredContentLayout", () => ({
  CenteredContentLayout: ({ children }: { children?: ReactNode }) => (
    <div>{children}</div>
  ),
}));
vi.mock(
  "@renderer/components/connected/RepositoriesRemoteActionsConnected",
  () => ({
    RepositoriesRemoteActionsConnected: () => null,
  })
);

const { RepositoriesRemote } = await import("../RepositoriesRemote");

const failWith = (error: { message: string; code?: string }) => {
  listResult.current = () => Promise.reject(error);
};

beforeEach(() => {
  listResult.current = () => new Promise<never>(() => {});
  vi.mocked(loreRepositoryList).mockClear();
});

describe("RepositoriesRemote — error state", () => {
  it("tells the user which server cannot be reached instead of the raw error", async () => {
    failWith({
      message: "Lore error 28: Disconnected from server",
      code: "unreachable",
    });

    render(<RepositoriesRemote />);

    expect(
      await screen.findByText(
        'remoteRepositories.unreachable.title {"name":"Production"}'
      )
    ).toBeTruthy();
    expect(screen.getByText("lore://prod.example.net")).toBeTruthy();
    expect(
      screen.getByText("remoteRepositories.unreachable.hint")
    ).toBeTruthy();
    expect(
      screen.queryByText("Lore error 28: Disconnected from server")
    ).toBeNull();
  });

  // Reached only after the login the thunk opened was cancelled or failed.
  it("tells the user they are signed out and offers to sign in", async () => {
    failWith({
      message: "Lore error 16: Not authenticated",
      code: "needsLogin",
    });

    render(<RepositoriesRemote />);

    expect(
      await screen.findByText(
        'remoteRepositories.signedOut.title {"name":"Production"}'
      )
    ).toBeTruthy();
    expect(screen.getByText("lore://prod.example.net")).toBeTruthy();
    expect(screen.queryByText("Lore error 16: Not authenticated")).toBeNull();
    expect(screen.queryByText("remoteRepositories.retry")).toBeNull();
  });

  // The thunk opens the login itself on a needsLogin failure, so signing in is
  // just a refetch.
  it("refetches the list when Sign in is pressed", async () => {
    failWith({ message: "Not authenticated", code: "needsLogin" });
    render(<RepositoriesRemote />);
    const signIn = await screen.findByText(
      "remoteRepositories.signedOut.signIn"
    );
    expect(loreRepositoryList).toHaveBeenCalledTimes(1);

    fireEvent.click(signIn);

    expect(loreRepositoryList).toHaveBeenCalledTimes(2);
  });

  it("still shows the error text for failures that are not connectivity", async () => {
    failWith({ message: "Internal error", code: "other" });

    render(<RepositoriesRemote />);

    expect(await screen.findByText("Internal error")).toBeTruthy();
    expect(
      screen.queryByText(/remoteRepositories\.unreachable\.title/)
    ).toBeNull();
  });

  it.each([
    ["unreachable", { message: "Disconnected", code: "unreachable" }],
    ["other", { message: "Internal error", code: "other" }],
  ])("refetches the list when Retry is pressed (%s)", async (_kind, error) => {
    failWith(error);
    render(<RepositoriesRemote />);
    const retry = await screen.findByText("remoteRepositories.retry");
    expect(loreRepositoryList).toHaveBeenCalledTimes(1);

    fireEvent.click(retry);

    expect(loreRepositoryList).toHaveBeenCalledTimes(2);
  });
});
