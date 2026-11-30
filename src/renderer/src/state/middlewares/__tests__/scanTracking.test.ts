// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { configureStore } from "@reduxjs/toolkit";
import { hashRepositoryPath } from "@renderer/utils/hashRepositoryPath";
import {
  __resetRunningScansForTests,
  startAfterRunningScans,
} from "@renderer/utils/runningScans";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { loreRepositoryScan } from "../../actions/loreRepositoryScan";
import repositoriesReducer, {
  initialState as repositoriesInitialState,
} from "../../slices/repositoriesSlice";
import { scanRepositoryMiddleware } from "../scanRepositoryMiddleware";

import type { SliceRepository } from "../../slices/repositoriesSlice";
import type { AwaitLoreInvokeOptions } from "@renderer/utils/awaitLoreInvoke";

const REPO_PATH = "/repo";
const REPO_ID = "repo-1";

// Each scan's Lore call stays open until the test finishes it with its files.
const openScans: Array<(files: string[]) => void> = [];
vi.mock("@renderer/utils/awaitLoreInvoke", () => ({
  awaitLoreInvoke: (options: AwaitLoreInvokeOptions<unknown>) =>
    new Promise<{ status: number }>((resolve) => {
      openScans.push((files) => {
        for (const path of files) {
          options.onEvent?.({
            tag: LoreEventTag.REPOSITORY_STATUS_FILE,
            data: { path },
          } as never);
        }
        resolve({ status: 0 });
      });
    }),
  createAbortError: () => new Error("aborted"),
}));

const makeStore = () =>
  configureStore({
    reducer: { repositories: repositoriesReducer },
    preloadedState: {
      repositories: {
        ...repositoriesInitialState,
        list: {
          [hashRepositoryPath(REPO_PATH)]: {
            id: REPO_ID,
            repositoryPath: REPO_PATH,
            statusFiles: [],
            ignoredPaths: [],
            outOfViewPaths: [],
          } as unknown as SliceRepository,
        },
      },
    },
    middleware: (getDefault) =>
      getDefault({ serializableCheck: false, immutableCheck: false }).concat(
        scanRepositoryMiddleware
      ),
  });

const storedFiles = (store: ReturnType<typeof makeStore>) =>
  store
    .getState()
    .repositories.list[
      hashRepositoryPath(REPO_PATH)
    ]!.statusFiles.map((file) => file.path);

const scan = (reason: "user" | "ignore-change") =>
  loreRepositoryScan({
    reason,
    repositoryPath: REPO_PATH,
    repositoryId: REPO_ID,
  });

describe("a scan that waits for a running scan", () => {
  beforeEach(() => {
    __resetRunningScansForTests();
    openScans.length = 0;
    vi.stubGlobal("window", { api: { loreCancel: vi.fn() } });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("keeps the running scan's result in the store", async () => {
    const store = makeStore();
    const first = store.dispatch(scan("user"));
    await vi.waitFor(() => expect(openScans).toHaveLength(1));

    const waiting = startAfterRunningScans(REPO_PATH, () =>
      store.dispatch(scan("ignore-change"))
    );

    openScans[0](["first.txt"]);
    await first;
    await vi.waitFor(() => expect(openScans).toHaveLength(2));

    // The waiting scan started only after the first one's result was stored.
    expect(storedFiles(store)).toEqual(["first.txt"]);
    expect(
      store.getState().repositories.list[hashRepositoryPath(REPO_PATH)]!
        .lastScannedAt
    ).toBeDefined();

    openScans[1](["second.txt"]);
    await waiting;
    expect(storedFiles(store)).toEqual(["second.txt"]);
  });
});
