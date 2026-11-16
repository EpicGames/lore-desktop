// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// @vitest-environment jsdom

import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ReactNode } from "react";

const openDirectory = vi.fn();

const dispatch = vi.hoisted(() =>
  vi.fn(() => ({ unwrap: () => Promise.resolve([]) }))
);
const servers = vi.hoisted(() => []);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@renderer/state/hooks", () => ({
  useAppDispatch: () => dispatch,
  useAppSelector: (selector: (s: unknown) => unknown) =>
    selector({ global: { lastUsedRepositoryLocation: "/repos" } }),
}));

vi.mock("@renderer/state/selectors/remoteServersSelector", () => ({
  selectRemoteServers: () => servers,
}));

vi.mock("@renderer/state/selectors/inFlightClonesSelector", () => ({
  selectCloningRepositoryUrls: () => ({}),
  selectCloningLocalPaths: () => ({}),
}));

vi.mock("@renderer/state/slices/globalSlice", () => ({
  setLastUsedRepositoryLocation: vi.fn((path: string) => ({
    type: "global/setLastUsedRepositoryLocation",
    payload: path,
  })),
}));

vi.mock("@renderer/state/actions/loreRepositoryClone", () => ({
  loreRepositoryClone: vi.fn(() => ({ type: "lore/repositoryClone" })),
}));

vi.mock("@renderer/state/actions/loreRepositoryList", () => ({
  loreRepositoryList: vi.fn(() => ({ type: "lore/repositoryList" })),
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
  Select: () => null,
}));

const { CloneRepositoryModalConnected } =
  await import("../CloneRepositoryModalConnected");

const renderModal = async () => {
  await act(async () => {
    render(
      <CloneRepositoryModalConnected
        isOpen
        onClose={() => {}}
        repo={{ repositoryName: "repo", serverUrl: "lores://server-a" }}
      />
    );
  });
};

const clickBrowse = async () => {
  await act(async () => {
    fireEvent.click(screen.getByText("clone.modal.browse"));
  });
};

beforeEach(() => {
  openDirectory.mockReset();
  window.api = {
    openDirectory,
    getDefaultRepositoryLocation: vi.fn(() => Promise.resolve("/default")),
  } as unknown as typeof window.api;
});

describe("CloneRepositoryModalConnected — browse", () => {
  it("opens the picker at the location field's value", async () => {
    openDirectory.mockResolvedValue({ canceled: true, path: null });
    await renderModal();

    await clickBrowse();

    expect(openDirectory).toHaveBeenCalledWith(
      "new-repository-location",
      "/repos"
    );
  });

  it("opens the next picker at the folder picked last", async () => {
    openDirectory.mockResolvedValueOnce({ canceled: false, path: "/picked" });
    openDirectory.mockResolvedValueOnce({ canceled: true, path: null });
    await renderModal();

    await clickBrowse();
    await clickBrowse();

    expect(openDirectory).toHaveBeenLastCalledWith(
      "new-repository-location",
      "/picked"
    );
  });
});
