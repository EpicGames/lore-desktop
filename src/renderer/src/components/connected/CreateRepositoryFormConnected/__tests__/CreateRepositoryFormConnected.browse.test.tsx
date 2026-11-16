// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// @vitest-environment jsdom

import { act, fireEvent, render, screen } from "@testing-library/react";
import { Suspense } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ReactNode } from "react";

const openDirectory = vi.fn();

// Stable like the real hook: a fresh dispatch per render re-runs the org
// loading effect forever.
const dispatch = vi.hoisted(() =>
  vi.fn(() => ({ unwrap: () => Promise.resolve([]) }))
);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@renderer/state/hooks", () => ({
  useAppDispatch: () => dispatch,
  useAppSelector: (selector: (s: unknown) => unknown) =>
    selector({
      orgs: { organizations: null },
      global: { lastUsedRepositoryLocation: "/repos" },
    }),
}));

vi.mock("@renderer/state/selectors/orgNamesForServerSelector", () => ({
  selectOrgNamesForServer: () => null,
}));

vi.mock("@renderer/state/selectors/remoteServersSelector", () => ({
  selectRemoteServers: () => [],
}));

vi.mock("@renderer/state/slices/globalSlice", () => ({
  setLastUsedRepositoryLocation: vi.fn((path: string) => ({
    type: "global/setLastUsedRepositoryLocation",
    payload: path,
  })),
}));

vi.mock("@renderer/state/slices/serversSlice", () => ({
  cacheRepositories: vi.fn(() => ({ type: "servers/cacheRepositories" })),
}));

vi.mock("@renderer/state/actions/loreRepositoryCreateAndLoad", () => ({
  loreRepositoryCreateAndLoad: vi.fn(() => ({ type: "lore/repositoryCreate" })),
}));

vi.mock("@renderer/state/actions/loreRepositoryList", () => ({
  loreRepositoryList: vi.fn(() => ({ type: "lore/repositoryList" })),
}));

vi.mock("@renderer/utils/runtimeSettings", () => ({
  runtimeSettings: Promise.resolve({ token: "test-token" }),
}));

vi.mock("@epicgames/eds-react", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  EDSProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
  Modal: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  ModalHeader: () => null,
  ModalContent: ({ children }: { children: ReactNode }) => <>{children}</>,
  ModalFooter: () => null,
  Button: ({
    children,
    onClick,
  }: {
    children?: ReactNode;
    onClick?: () => void;
  }) => <button onClick={onClick}>{children}</button>,
  TextField: () => null,
  ComboBox: () => null,
}));

const { CreateRepositoryFormConnected } =
  await import("../CreateRepositoryFormConnected");

// render()'s act() wrapper is synchronous and can't await the
// runtimeSettings promise the component suspends on.
const renderForm = async () => {
  await act(async () => {
    render(
      <Suspense fallback={null}>
        <CreateRepositoryFormConnected
          onClose={() => {}}
          serverUrl="lores://server-a"
        />
      </Suspense>
    );
  });
};

const clickBrowse = async () => {
  await act(async () => {
    fireEvent.click(screen.getByText("createRepository.button.browse"));
  });
};

beforeEach(() => {
  openDirectory.mockReset();
  window.api = {
    openDirectory,
    getDefaultRepositoryLocation: vi.fn(() => Promise.resolve("/default")),
  } as unknown as typeof window.api;
});

describe("CreateRepositoryFormConnected — browse", () => {
  it("opens the picker at the location field's value", async () => {
    openDirectory.mockResolvedValue({ canceled: true, path: null });
    await renderForm();

    await clickBrowse();

    expect(openDirectory).toHaveBeenCalledWith(
      "new-repository-location",
      "/repos"
    );
  });

  it("opens the next picker at the folder picked last", async () => {
    openDirectory.mockResolvedValueOnce({ canceled: false, path: "/picked" });
    openDirectory.mockResolvedValueOnce({ canceled: true, path: null });
    await renderForm();

    await clickBrowse();
    await clickBrowse();

    expect(openDirectory).toHaveBeenLastCalledWith(
      "new-repository-location",
      "/picked"
    );
  });
});
