// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { configureStore } from "@reduxjs/toolkit";
import {
  enqueueLoreCall,
  MAX_BACKGROUND_PER_SCOPE,
} from "@renderer/utils/loreQueue";

import { backgroundFailureMiddleware } from "./backgroundFailureMiddleware";
import { backgroundProcessesMiddleware } from "./backgroundProcessesMiddleware";
import {
  branchListRefreshRule,
  dispatchBranchListRefresh,
} from "./branchListRefreshRules";
import alertBannersReducer from "../slices/alertBannersSlice";
import backgroundProcessesReducer, {
  ProcessStatus,
} from "../slices/backgroundProcessesSlice";
import branchesReducer from "../slices/branchesSlice";
import repositoriesReducer from "../slices/repositoriesSlice";

import type { BranchListTrigger } from "./branchListRefreshRules";

const { awaitLoreInvokeMock } = vi.hoisted(() => ({
  awaitLoreInvokeMock: vi.fn(),
}));
vi.mock("@renderer/utils/awaitLoreInvoke", () => ({
  awaitLoreInvoke: awaitLoreInvokeMock,
}));

describe("branchListRefreshRule", () => {
  it.each<[BranchListTrigger, string, string]>([
    ["firstLoad", "force", "throttled"],
    ["commit", "force", "none"],
    ["merge", "force", "none"],
    ["create", "force", "none"],
    ["archive", "force", "none"],
    ["push", "force", "none"],
    ["sync", "force", "force"],
    ["manual", "force", "force"],
    ["remoteEnabled", "force", "force"],
    ["view", "throttled", "throttled"],
  ])("%s -> local %s, remote %s", (trigger, local, remote) => {
    expect(branchListRefreshRule(trigger)).toMatchObject({ local, remote });
  });
});

describe("dispatchBranchListRefresh failure surfacing", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    awaitLoreInvokeMock.mockReset();
  });
  afterEach(() => vi.useRealTimers());

  const makeStore = () =>
    configureStore({
      reducer: {
        alertBanners: alertBannersReducer,
        backgroundProcesses: backgroundProcessesReducer,
        branches: branchesReducer,
        repositories: repositoriesReducer,
      },
      middleware: (getDefault) =>
        getDefault({ serializableCheck: false }).concat(
          backgroundProcessesMiddleware,
          backgroundFailureMiddleware
        ),
    });

  it("offline remote failure raises no toast or banner", async () => {
    awaitLoreInvokeMock.mockImplementation(
      async (opts: { args: { loreGlobalArgs?: { remote: boolean } } }) => {
        if (opts.args.loreGlobalArgs?.remote) {
          throw new Error("Disconnected from server");
        }
      }
    );
    const store = makeStore();

    const refresh = () =>
      dispatchBranchListRefresh(
        store.dispatch as never,
        { id: "repo-1", repositoryPath: "/repo" },
        branchListRefreshRule("manual"),
        { showProgress: true, background: true }
      );
    await refresh();
    const failedRows = () =>
      store
        .getState()
        .backgroundProcesses.processes.filter(
          (p) => p.status === ProcessStatus.FAILED
        );
    expect(failedRows()).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(60_000);
    await refresh();
    await vi.advanceTimersByTimeAsync(10_000);

    const state = store.getState();
    expect(state.alertBanners.alerts).toHaveLength(0);
    expect(failedRows()).toHaveLength(0);
    expect(
      state.branches.list["repo-1"].listStatus?.remote.error
    ).toMatchObject({ message: "Disconnected from server" });
  });
});

describe("dispatchBranchListRefresh queue priority", () => {
  beforeEach(() => {
    awaitLoreInvokeMock.mockReset();
  });

  // The review's repro: Branch Explorer's history loads fill the background pool.
  it("a sync's remote listing does not wait behind background reads", async () => {
    const path = "/repo-busy-background";
    const release: Array<() => void> = [];
    const backgroundJobs = Array.from(
      { length: MAX_BACKGROUND_PER_SCOPE * 2 },
      (_, i) =>
        enqueueLoreCall(
          `history:${i}`,
          () => new Promise<void>((resolve) => release.push(resolve)),
          { scope: path, priority: "background" }
        )
    );
    const listed: string[] = [];
    awaitLoreInvokeMock.mockImplementation(
      async (opts: { args: { loreGlobalArgs?: { remote: boolean } } }) => {
        listed.push(opts.args.loreGlobalArgs?.remote ? "remote" : "local");
        return { status: 0 };
      }
    );
    const store = configureStore({
      reducer: { branches: branchesReducer, repositories: repositoriesReducer },
    });

    const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
    const refresh = dispatchBranchListRefresh(
      store.dispatch,
      { id: "repo-busy", repositoryPath: path },
      branchListRefreshRule("sync")
    );
    await flush();

    expect(listed.sort()).toEqual(["local", "remote"]);
    while (release.length > 0) {
      release.splice(0).forEach((resolve) => resolve());
      await flush();
    }
    await Promise.all([refresh, ...backgroundJobs]);
  });
});
