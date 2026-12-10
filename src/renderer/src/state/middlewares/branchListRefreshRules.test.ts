// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { configureStore } from "@reduxjs/toolkit";
import { hashRepositoryPath } from "@renderer/utils/hashRepositoryPath";
import {
  enqueueLoreCall,
  MAX_BACKGROUND_PER_SCOPE,
} from "@renderer/utils/loreQueue";

import { backgroundFailureMiddleware } from "./backgroundFailureMiddleware";
import { backgroundProcessesMiddleware } from "./backgroundProcessesMiddleware";
import {
  branchListRefreshOutcome,
  branchListRefreshRule,
  dispatchBranchListRefresh,
} from "./branchListRefreshRules";
import alertBannersReducer from "../slices/alertBannersSlice";
import backgroundProcessesReducer, {
  ProcessStatus,
} from "../slices/backgroundProcessesSlice";
import branchesReducer from "../slices/branchesSlice";
import globalReducer, {
  initialState as globalInitialState,
} from "../slices/globalSlice";
import repositoriesReducer, {
  initialState as repositoriesInitialState,
} from "../slices/repositoriesSlice";

import type { BranchListTrigger } from "./branchListRefreshRules";

const { awaitLoreInvokeMock } = vi.hoisted(() => ({
  awaitLoreInvokeMock: vi.fn(),
}));
vi.mock("@renderer/utils/awaitLoreInvoke", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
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
    ["remoteEnabled", "none", "force"],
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
        global: globalReducer,
        alertBanners: alertBannersReducer,
        backgroundProcesses: backgroundProcessesReducer,
        branches: branchesReducer,
        repositories: repositoriesReducer,
      },
      preloadedState: {
        global: {
          ...globalInitialState,
          branchFilter: { local: true, remote: true, archived: false },
        },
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

describe("dispatchBranchListRefresh follows the Remote filter", () => {
  beforeEach(() => {
    awaitLoreInvokeMock.mockReset().mockResolvedValue(undefined);
  });

  const makeStore = (remote: boolean, isLocalOnly = false) =>
    configureStore({
      reducer: {
        global: globalReducer,
        branches: branchesReducer,
        repositories: repositoriesReducer,
      },
      preloadedState: {
        global: {
          ...globalInitialState,
          branchFilter: { local: true, remote, archived: false },
        },
        repositories: {
          ...repositoriesInitialState,
          list: {
            [hashRepositoryPath("/repo")]: {
              id: "repo-1",
              repositoryPath: "/repo",
              isLocalOnly,
            },
          },
        },
      } as never,
      middleware: (getDefault) => getDefault({ serializableCheck: false }),
    });

  const locations = () =>
    awaitLoreInvokeMock.mock.calls.map(([opts]) =>
      opts.args.loreGlobalArgs?.remote ? "remote" : "local"
    );

  const run = async (store: ReturnType<typeof makeStore>, trigger: never) => {
    await dispatchBranchListRefresh(
      store.dispatch as never,
      { id: "repo-1", repositoryPath: "/repo" },
      branchListRefreshRule(trigger)
    );
  };

  it("remote off: sync lists local only", async () => {
    await run(makeStore(false), "sync" as never);
    expect(locations()).toEqual(["local"]);
  });

  it("remote on: sync lists both", async () => {
    await run(makeStore(true), "sync" as never);
    expect(locations().sort()).toEqual(["local", "remote"]);
  });

  it("local-only repo never lists remote even with remote on", async () => {
    await run(makeStore(true, true), "manual" as never);
    expect(locations()).toEqual(["local"]);
  });

  describe("outcome", () => {
    const failing = (location: "local" | "remote", error: Error) => {
      awaitLoreInvokeMock.mockImplementation(async (opts) => {
        const remote = !!opts.args.loreGlobalArgs?.remote;
        if ((location === "remote") === remote) throw error;
        return undefined;
      });
    };

    const outcome = async () =>
      branchListRefreshOutcome(
        await dispatchBranchListRefresh(
          makeStore(true).dispatch as never,
          { id: "repo-1", repositoryPath: "/repo" },
          branchListRefreshRule("sync")
        )
      );

    const abortError = () =>
      Object.assign(new Error("aborted"), { name: "AbortError" });

    it("is ok when only the remote listing fails", async () => {
      failing("remote", new Error("offline"));
      expect(await outcome()).toBe("ok");
    });

    it("is error when the local listing fails", async () => {
      failing("local", new Error("broken"));
      expect(await outcome()).toBe("error");
    });

    it("is cancelled when the local listing is cancelled", async () => {
      failing("local", abortError());
      expect(await outcome()).toBe("cancelled");
    });
  });
});

describe("dispatchBranchListRefresh deferred progress", () => {
  it("defers the remote toast and leaves local without it", async () => {
    awaitLoreInvokeMock.mockReset().mockResolvedValue(undefined);
    const pendingArgs: Array<{
      location: string;
      showDeferredProgress?: boolean;
    }> = [];
    const store = configureStore({
      reducer: {
        global: globalReducer,
        branches: branchesReducer,
        repositories: repositoriesReducer,
      },
      preloadedState: {
        global: {
          ...globalInitialState,
          branchFilter: { local: true, remote: true, archived: false },
        },
      } as never,
      middleware: (getDefault) =>
        getDefault({ serializableCheck: false }).concat(
          () => (next) => (action) => {
            const a = action as { type?: string; meta?: { arg?: never } };
            if (a.type === "lore/branchList/pending") {
              pendingArgs.push(a.meta!.arg!);
            }
            return next(action);
          }
        ),
    });

    await dispatchBranchListRefresh(
      store.dispatch as never,
      { id: "repo-1", repositoryPath: "/repo" },
      branchListRefreshRule("manual"),
      { showProgress: true }
    );

    const byLocation = (location: string) =>
      pendingArgs.find((arg) => arg.location === location);
    expect(byLocation("remote")?.showDeferredProgress).toBe(true);
    expect(byLocation("local")?.showDeferredProgress).toBeUndefined();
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
      reducer: {
        global: globalReducer,
        branches: branchesReducer,
        repositories: repositoriesReducer,
      },
      preloadedState: {
        global: {
          ...globalInitialState,
          branchFilter: { local: true, remote: true, archived: false },
        },
      } as never,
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
