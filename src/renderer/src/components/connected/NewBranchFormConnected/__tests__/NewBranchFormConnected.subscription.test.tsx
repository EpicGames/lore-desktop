// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Real reducers and selectors: the dialog stays open while the post-create
// branch-list refetch streams and creators resolve, so neither may re-render it
// unless a branch name changes.
//
// @vitest-environment jsdom

import { LoreBranchLocation, LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { configureStore } from "@reduxjs/toolkit";
import { loreLoadRepository } from "@renderer/state/actions/loreLoadRepository";
import branchesReducer, {
  initialState as branchesInitialState,
  loreBranchListEntries,
} from "@renderer/state/slices/branchesSlice";
import globalReducer, {
  initialState as globalInitialState,
} from "@renderer/state/slices/globalSlice";
import repositoriesReducer from "@renderer/state/slices/repositoriesSlice";
import usersReducer, {
  loreUserInfoEntry,
} from "@renderer/state/slices/usersSlice";
import { fireEvent, render, screen } from "@testing-library/react";
import { act } from "react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Option } from "@epicgames/eds-react";
import type {
  LoreBranchListEntryEventData,
  LoreEventTagLoreEventMap,
} from "@lore-vcs/sdk/types/events";
import type { SliceRepository } from "@renderer/state/slices/repositoriesSlice";
import type { ReactNode } from "react";

const comboBox = vi.hoisted(() => ({
  renders: 0,
  options: [] as Option<string>[],
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@epicgames/eds-react", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  EDSProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
  Modal: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  ModalHeader: () => null,
  ModalContent: ({ children }: { children: ReactNode }) => <>{children}</>,
  ModalFooter: () => null,
  ComboBox: ({ options }: { options: Option<string>[] }) => {
    comboBox.renders++;
    comboBox.options = options;
    return null;
  },
  TextField: () => null,
}));

const { NewBranchFormConnected } = await import("../NewBranchFormConnected");

const REPO_ID = "repo-new-branch";
const REPO_PATH = "/repos/new-branch";

const branch = (id: string, name: string): LoreBranchListEntryEventData =>
  ({
    id,
    name,
    location: LoreBranchLocation.LOCAL,
    category: "feature",
    latest: "rev-1",
    stack: [],
    creator: "user-1",
    created: 1728900000000,
    isCurrent: false,
  }) as LoreBranchListEntryEventData;

const entries = (branches: LoreBranchListEntryEventData[]) =>
  loreBranchListEntries({
    commandId: "cmd-refetch",
    metadata: { repositoryId: REPO_ID },
    events: branches.map(
      (data) =>
        ({
          tag: LoreEventTag.BRANCH_LIST_ENTRY,
          tagName: "branchListEntry",
          userContext: 0,
          data,
        }) as LoreEventTagLoreEventMap[LoreEventTag.BRANCH_LIST_ENTRY]
    ),
  });

const setup = (opts: { remoteEnabled?: boolean } = {}) => {
  const store = configureStore({
    reducer: {
      global: globalReducer,
      repositories: repositoriesReducer,
      branches: branchesReducer,
      users: usersReducer,
    },
    preloadedState: {
      global: {
        ...globalInitialState,
        branchFilter: {
          local: true,
          remote: opts.remoteEnabled ?? false,
          archived: false,
        },
      },
      branches: {
        ...branchesInitialState,
        list: {
          [REPO_ID]: {
            local: {
              "branch-main": branch("branch-main", "main"),
              "branch-dev": branch("branch-dev", "dev"),
            },
            remote: {
              "branch-remote": branch("branch-remote", "remote-only"),
            },
            isListingBranches: false,
            hasCompletedBranchList: true,
          },
        },
      },
    },
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware({
        serializableCheck: false,
        immutableCheck: false,
      }),
  });

  act(() => {
    store.dispatch(
      loreLoadRepository.fulfilled(
        {
          id: REPO_ID,
          repositoryPath: REPO_PATH,
          repositoryName: "new-branch",
          statusRevision: {
            repository: REPO_ID,
            branch: "branch-main",
            branchName: "main",
          },
          statusFiles: [],
          ignoredPaths: [],
        } as unknown as SliceRepository,
        "req",
        { path: REPO_PATH }
      )
    );
  });

  render(
    <Provider store={store}>
      <MemoryRouter>
        <NewBranchFormConnected />
      </MemoryRouter>
    </Provider>
  );

  return store;
};

// Entry batches are auto-batched, so RTK notifies subscribers on a later frame;
// waiting for it keeps a "did not re-render" assertion from passing vacuously.
const dispatchAndFlush = async (
  store: ReturnType<typeof setup>,
  action: Parameters<ReturnType<typeof setup>["dispatch"]>[0]
) => {
  await act(async () => {
    store.dispatch(action);
    await new Promise((resolve) => setTimeout(resolve, 50));
  });
};

describe("NewBranchFormConnected branch-list subscription", () => {
  beforeEach(() => {
    comboBox.renders = 0;
    comboBox.options = [];
  });

  it("does not re-render when a creator resolves", async () => {
    const store = setup();
    const rendersAfterMount = comboBox.renders;

    await dispatchAndFlush(
      store,
      loreUserInfoEntry({
        event: { data: { id: "user-1", name: "Ada" } },
        metadata: { repositoryId: REPO_ID },
      } as unknown as Parameters<typeof loreUserInfoEntry>[0])
    );

    expect(comboBox.renders).toBe(rendersAfterMount);
  });

  it("does not re-render when a streamed batch re-sends known branches", async () => {
    const store = setup();
    const rendersAfterMount = comboBox.renders;

    await dispatchAndFlush(
      store,
      entries([branch("branch-main", "main"), branch("branch-dev", "dev")])
    );

    expect(comboBox.renders).toBe(rendersAfterMount);
  });

  it("parent list hides remote-only branches when remote is off", () => {
    setup();

    const names = comboBox.options.map((option) => option.value);
    expect(names).toContain("dev");
    expect(names).not.toContain("remote-only");
  });

  it("parent list offers remote-only branches when remote is on", () => {
    setup({ remoteEnabled: true });

    expect(comboBox.options.map((option) => option.value)).toContain(
      "remote-only"
    );
  });

  it("offers a branch as soon as a batch brings a new name", async () => {
    const store = setup();

    await dispatchAndFlush(
      store,
      entries([branch("branch-new", "feature/new")])
    );

    expect(comboBox.options.map((option) => option.value)).toContain(
      "feature/new"
    );
  });

  it("its Remote toggle adds remote branches to the parent list, and removes them again", async () => {
    const store = setup();
    const toggle = screen.getByRole("button", { name: "branches.remote" });
    expect(toggle.getAttribute("aria-pressed")).toBe("false");
    expect(comboBox.options.map((o) => o.label)).not.toContain("remote-only");

    await act(async () => {
      fireEvent.click(toggle);
    });
    expect(store.getState().global.branchFilter.remote).toBe(true);
    expect(comboBox.options.map((o) => o.label)).toContain("remote-only");

    await act(async () => {
      fireEvent.click(toggle);
    });
    expect(store.getState().global.branchFilter.remote).toBe(false);
  });
});
