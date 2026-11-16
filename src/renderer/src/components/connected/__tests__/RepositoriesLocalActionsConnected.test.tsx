// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// @vitest-environment jsdom

import { addAlertBanner } from "@renderer/state/slices/alertBannersSlice";
import { removeStaleRepositories } from "@renderer/state/slices/repositoriesSlice";
import { hashRepositoryPath } from "@shared/hashRepositoryPath";
import { act, render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { UnknownAction } from "@reduxjs/toolkit";
import type { SliceRepository } from "@renderer/state/slices/repositoriesSlice";
import type { RepositoryActionResult } from "@shared/fs";

const REPO = {
  id: "1",
  repositoryName: "Fortuna",
  repositoryPath: "/repos/a",
} as SliceRepository;

const harness = vi.hoisted(() => ({
  loadRejection: undefined as unknown,
  dispatched: [] as UnknownAction[],
  onOpen: null as ((repo: SliceRepository) => Promise<void>) | null,
  onOpenFolder: null as ((repo: SliceRepository) => Promise<void>) | null,
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@renderer/state/actions/loreLoadRepository", () => ({
  loreLoadRepository: () => ({ type: "lore/loadRepository" }),
}));
vi.mock("@renderer/state/actions/loreRefreshLocalRepositories", () => ({
  loreRefreshLocalRepositories: () => ({ type: "lore/refreshLocal" }),
}));
vi.mock("@renderer/state/hooks", () => ({
  useAppDispatch: () => (action: UnknownAction) => {
    harness.dispatched.push(action);
    if (action.type === "lore/loadRepository") {
      return { unwrap: () => Promise.reject(harness.loadRejection) };
    }
    return action;
  },
}));
vi.mock("@renderer/utils/runtimeSettings", () => ({
  // Pre-resolved so React's use() reads it without suspending.
  runtimeSettings: Object.assign(Promise.resolve({ token: undefined }), {
    status: "fulfilled",
    value: { token: undefined },
  }),
}));
vi.mock("redux-first-history", () => ({ push: vi.fn() }));
vi.mock("@epicgames/eds-react", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ArrowsRotateRightIcon: () => null,
  Button: () => null,
  Chip: () => null,
  ProgressIndicator: () => null,
  SearchInput: () => null,
  Tag: () => null,
  Text: () => null,
  Tooltip: () => null,
}));
vi.mock("@renderer/layouts/CenteredContentLayout", () => ({
  CenteredContentLayout: () => null,
}));
vi.mock("@renderer/components/connected/CloneRepositoryModalConnected", () => ({
  CloneRepositoryModalConnected: () => null,
}));
vi.mock("@renderer/components/connected/CreateRepositoryFormConnected", () => ({
  CreateRepositoryFormConnected: () => null,
}));
vi.mock(
  "@renderer/components/connected/DeleteRepositoryDialogConnected",
  () => ({ DeleteRepositoryDialogConnected: () => null })
);
vi.mock("../NewRepositoryDropdownConnected", () => ({
  NewRepositoryDropdownConnected: () => null,
}));
vi.mock("@renderer/components/LoadingProgressBar", () => ({
  LoadingProgressBar: () => null,
}));
vi.mock("@renderer/components/RepositoriesTable", () => ({
  RepositoriesTable: (props: {
    onOpen: (repo: SliceRepository) => Promise<void>;
    onOpenFolder: (repo: SliceRepository) => Promise<void>;
  }) => {
    harness.onOpen = props.onOpen;
    harness.onOpenFolder = props.onOpenFolder;
    return null;
  },
}));

const api = {
  checkRepositoryExists: vi.fn((_path: string) => Promise.resolve(true)),
  openRepositoryFolder: vi.fn(
    (_key: string): Promise<RepositoryActionResult> =>
      Promise.resolve({ ok: true })
  ),
  confirmRepositoryAdmission: vi.fn(
    (_key: string, _path: string): Promise<RepositoryActionResult> =>
      Promise.resolve({ ok: true })
  ),
};
(window as unknown as { api: unknown }).api = api;

const { RepositoriesLocalActionsConnected } =
  await import("../RepositoriesLocalActionsConnected");

const openRepoRejectingWith = async (rejection: unknown) => {
  harness.loadRejection = rejection;
  render(
    <RepositoriesLocalActionsConnected
      pageTitle="Local"
      filteredRepos={[REPO]}
      searchValue=""
      onSearchChange={() => {}}
      onSearchClear={() => {}}
    />
  );
  await act(() => harness.onOpen!(REPO));
};

const banners = () => harness.dispatched.filter(addAlertBanner.match);

const REPO_KEY = hashRepositoryPath(REPO.repositoryPath);

const renderActions = () =>
  render(
    <RepositoriesLocalActionsConnected
      pageTitle="Local"
      filteredRepos={[REPO]}
      searchValue=""
      onSearchChange={() => {}}
      onSearchClear={() => {}}
    />
  );

beforeEach(() => {
  harness.dispatched = [];
  harness.onOpen = null;
  harness.onOpenFolder = null;
  api.checkRepositoryExists.mockReset();
  api.checkRepositoryExists.mockResolvedValue(true);
  api.openRepositoryFolder.mockReset();
  api.openRepositoryFolder.mockResolvedValue({ ok: true });
  api.confirmRepositoryAdmission.mockReset();
  api.confirmRepositoryAdmission.mockResolvedValue({ ok: true });
});

describe("RepositoriesLocalActionsConnected — open folder", () => {
  const openFolder = async () => {
    renderActions();
    await act(() => harness.onOpenFolder!(REPO));
  };

  it("asks main to reveal the entry by key, not by path", async () => {
    await openFolder();

    expect(api.openRepositoryFolder).toHaveBeenCalledExactlyOnceWith(REPO_KEY);
    expect(api.confirmRepositoryAdmission).not.toHaveBeenCalled();
    expect(banners()).toHaveLength(0);
  });

  it("has main confirm an unregistered entry, then retries once", async () => {
    api.openRepositoryFolder.mockResolvedValueOnce({
      ok: false,
      reason: "not-registered",
    });

    await openFolder();

    expect(api.confirmRepositoryAdmission).toHaveBeenCalledExactlyOnceWith(
      REPO_KEY,
      REPO.repositoryPath
    );
    expect(api.openRepositoryFolder).toHaveBeenCalledTimes(2);
    expect(banners()).toHaveLength(0);
  });

  it("does nothing more when the user cancels main's dialog", async () => {
    api.openRepositoryFolder.mockResolvedValueOnce({
      ok: false,
      reason: "not-registered",
    });
    api.confirmRepositoryAdmission.mockResolvedValueOnce({
      ok: false,
      reason: "declined",
    });

    await openFolder();

    expect(api.openRepositoryFolder).toHaveBeenCalledTimes(1);
    expect(banners()).toHaveLength(0);
  });

  it("reports an entry main refuses to register", async () => {
    api.openRepositoryFolder.mockResolvedValueOnce({
      ok: false,
      reason: "not-registered",
    });
    api.confirmRepositoryAdmission.mockResolvedValueOnce({
      ok: false,
      reason: "refused",
    });

    await openFolder();

    expect(api.openRepositoryFolder).toHaveBeenCalledTimes(1);
    expect(banners()).toHaveLength(1);
    expect(banners()[0].payload).toMatchObject({
      status: "warning",
      message: "repositories.showInFolder.failed",
    });
  });

  it("reports a failed request", async () => {
    api.openRepositoryFolder.mockRejectedValueOnce(new Error("ipc"));

    await openFolder();

    expect(banners()).toHaveLength(1);
  });
});

describe("RepositoriesLocalActionsConnected — missing local copy", () => {
  it("drops the entry by its list key", async () => {
    api.checkRepositoryExists.mockResolvedValueOnce(false);
    renderActions();

    await act(() => harness.onOpen!(REPO));

    expect(harness.dispatched).toContainEqual(
      removeStaleRepositories([REPO_KEY])
    );
  });
});

describe("RepositoriesLocalActionsConnected — opening a repository", () => {
  it("shows a banner with the error when the load rejects", async () => {
    // .unwrap() rejects with a SerializedError, not an Error instance.
    await openRepoRejectingWith({
      name: "Error",
      message: "No authentication configured on server",
    });

    expect(banners()).toHaveLength(1);
    expect(banners()[0].payload).toMatchObject({
      id: `open-repository-failed-${REPO.repositoryPath}`,
      status: "critical",
      message: "repositories.openFailed",
    });
  });

  it("shows no banner when the load was superseded", async () => {
    await openRepoRejectingWith("superseded");

    expect(banners()).toHaveLength(0);
  });

  it("shows no banner when the load was aborted", async () => {
    await openRepoRejectingWith({ name: "AbortError", message: "Aborted" });

    expect(banners()).toHaveLength(0);
  });
});
