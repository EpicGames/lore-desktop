// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT
//
// @vitest-environment jsdom

import { configureStore } from "@reduxjs/toolkit";
import { loreBranchSwitch } from "@renderer/state/actions/loreBranchSwitch";
import { loreLoadRepository } from "@renderer/state/actions/loreLoadRepository";
import branchesReducer from "@renderer/state/slices/branchesSlice";
import filesTreeReducer from "@renderer/state/slices/filesTreeSlice";
import repositoriesReducer from "@renderer/state/slices/repositoriesSlice";
import submitFlowReducer from "@renderer/state/slices/submitFlowSlice";
import i18n from "@renderer/utils/i18n";
import { render, screen } from "@testing-library/react";
import { act } from "react";
import { I18nextProvider } from "react-i18next";
import { Provider } from "react-redux";
import { describe, expect, it, vi } from "vitest";

import type { SliceRepository } from "@renderer/state/slices/repositoriesSlice";

vi.mock("electron-log", () => {
  const fns = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };
  return { default: fns, ...fns };
});

vi.mock("../../../plugins/OverridableSlot", () => ({
  OverridableSlot: ({ children }: { children?: React.ReactNode }) => (
    <>{children}</>
  ),
}));

// Spread the original: FilesTree imports its attribute-name constants too.
vi.mock("../../FilesTreeContextMenuConnected", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  FilesTreeContextMenuConnected: () => null,
}));

vi.mock("../../RepositoryViewModalConnected", () => ({
  RepositoryViewModalConnected: () => null,
}));

const { FilesTreeConnected } = await import("../FilesTreeConnected");

const REPO_PATH = "/repos/switching";
const REPO_ID = "repo-switching";
const SWITCH_ARGS = {
  repositoryPath: REPO_PATH,
  repositoryId: REPO_ID,
  branch: "feature",
  showProgress: true,
};

const statusRead = () =>
  loreLoadRepository.fulfilled(
    {
      id: REPO_ID,
      repositoryPath: REPO_PATH,
      repositoryName: "switching",
      statusRevision: {
        repository: REPO_ID,
        branch: "b1",
        branchName: "main",
        revision: "rev-1",
        revisionNumber: 1,
        revisionLocal: "rev-1",
        revisionLocalNumber: 1,
      },
      statusFiles: [],
      ignoredPaths: [],
      orgName: null,
      serverUrl: null,
    } as unknown as SliceRepository,
    "req",
    { path: REPO_PATH }
  );

const makeStore = () =>
  configureStore({
    reducer: {
      repositories: repositoriesReducer,
      filesTree: filesTreeReducer,
      submitFlow: submitFlowReducer,
      branches: branchesReducer,
      router: () => ({ location: { pathname: "/" } }),
    },
    middleware: (getDefault) =>
      getDefault({ serializableCheck: false, immutableCheck: false }),
  });

const renderConnected = (store: ReturnType<typeof makeStore>) =>
  render(
    <I18nextProvider i18n={i18n}>
      <Provider store={store}>
        <FilesTreeConnected />
      </Provider>
    </I18nextProvider>
  );

describe("FilesTreeConnected — during a branch switch", () => {
  it("f26911-4: shows a 'Switching branch…' label over the dimmed tree", () => {
    const store = makeStore();
    act(() => {
      store.dispatch(statusRead());
      store.dispatch(loreBranchSwitch.pending("switch-1", SWITCH_ARGS));
    });

    renderConnected(store);

    const label = screen.getByRole("status");
    expect(label.textContent).toBe("Switching branch…");
    const tree = label.nextElementSibling as HTMLElement | null;
    expect(tree?.style.opacity).toBe("0.5");
    expect(tree?.style.pointerEvents).toBe("none");
  });

  it("f26911-4: drops the label and the dimming once the switch finishes", () => {
    const store = makeStore();
    act(() => {
      store.dispatch(statusRead());
      store.dispatch(loreBranchSwitch.pending("switch-1", SWITCH_ARGS));
    });

    const { container } = renderConnected(store);

    act(() => {
      store.dispatch(
        loreBranchSwitch.fulfilled(undefined, "switch-1", SWITCH_ARGS)
      );
    });

    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByText("Switching branch…")).toBeNull();
    const tree = container.firstElementChild as HTMLElement | null;
    expect(tree?.style.opacity).toBe("");
  });
});
