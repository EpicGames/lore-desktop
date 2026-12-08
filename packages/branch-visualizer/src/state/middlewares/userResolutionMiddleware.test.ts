// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreBranchLocation, LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { pendingUserInfoRequests } from "./ipcMiddleware";
import { createUserResolutionMiddleware } from "./userResolutionMiddleware";
import { LoreCommands } from "../../types/loreCommandsTypes";
import {
  ARRIVAL_FLUSH_INTERVAL_MS,
  DATED_FETCH_CAP,
} from "../../utils/graph/constants";
import { branchListRequested } from "../actions/branchList";
import { revisionHistoryRequested } from "../actions/revisionHistory";
import { userInfoRequested } from "../actions/userInfo";
import { loreRevisionHistoryBatch } from "../slices/revisionsSlice";
import { createStoreWithIpcProvider } from "../store";

import type {
  IIpcProvider,
  IpcCallbackPayload,
  LoreCallbackPayload,
} from "../../types/types";
import type { IRevisionMetadata } from "../actions/revisionHistory";
import type {
  LoreBranchListEntryEventData,
  LoreRevisionHistoryEntryEventData,
} from "@lore-vcs/sdk/types/events";
import type { Store } from "@reduxjs/toolkit";

interface IMockFiltersSlice {
  showAllPersonalBranches: boolean;
  shownPersonalBranchOwners: string[];
}

interface IMockState {
  branchesSlice: {
    list: {
      local: LoreBranchListEntryEventData[];
      remote: LoreBranchListEntryEventData[];
    };
  };
  usersSlice: {
    list: Record<string, { name: string }>;
    currentUserId: string | null;
  };
  filtersSlice: IMockFiltersSlice;
  languageSlice: { language: string };
}

const createMockState = (
  overrides: {
    branches?: LoreBranchListEntryEventData[];
    users?: Record<string, { name: string }>;
    currentUserId?: string | null;
    filters?: Partial<IMockFiltersSlice>;
  } = {}
): IMockState => ({
  branchesSlice: { list: { local: overrides.branches ?? [], remote: [] } },
  usersSlice: {
    list: overrides.users ?? {},
    currentUserId: overrides.currentUserId ?? null,
  },
  filtersSlice: {
    showAllPersonalBranches: true,
    shownPersonalBranchOwners: [],
    ...overrides.filters,
  },
  languageSlice: { language: "en" },
});

const historyEntry = (
  revision: string,
  authors: Partial<IRevisionMetadata>
) => ({
  event: {
    revision,
    revisionNumber: 1,
    parent: ["", ""],
  } as LoreRevisionHistoryEntryEventData,
  metadata: { branch: "b1", ...authors } as IRevisionMetadata,
  location: LoreBranchLocation.LOCAL,
});

const personalBranch = (
  id: string,
  creator: string
): LoreBranchListEntryEventData => ({
  location: LoreBranchLocation.REMOTE,
  id,
  name: id,
  category: "personal",
  latest: `${id}-latest`,
  stack: [],
  creator,
  created: 1,
  isCurrent: false,
  archived: false,
});

const defaultBranch = (id: string): LoreBranchListEntryEventData => ({
  ...personalBranch(id, "u"),
  category: "default",
});

describe("userResolutionMiddleware", () => {
  let storeMock: Pick<Store, "dispatch" | "getState">;
  let nextMock: ReturnType<typeof vi.fn>;
  let dispatchMock: ReturnType<typeof vi.fn>;
  let beforeState: IMockState;
  let afterState: IMockState;
  let phase: "before" | "after";
  let middleware: ReturnType<ReturnType<typeof createUserResolutionMiddleware>>;

  beforeEach(() => {
    vi.resetAllMocks();
    nextMock = vi.fn();
    dispatchMock = vi.fn();
    phase = "before";
    beforeState = createMockState();
    afterState = createMockState();
    storeMock = {
      dispatch: dispatchMock,
      getState: () => (phase === "before" ? beforeState : afterState),
    };
    nextMock.mockImplementation((action: unknown) => {
      phase = "after";
      return action;
    });
    middleware = createUserResolutionMiddleware()(
      storeMock as unknown as Parameters<
        ReturnType<typeof createUserResolutionMiddleware>
      >[0]
    );
  });

  const dispatchThrough = (action: { type: string }) => {
    phase = "before";
    middleware(nextMock)(action);
  };

  it("requests the creator of a personal branch with zero revisions (regression case)", () => {
    afterState = createMockState({
      branches: [personalBranch("p1", "creator-1")],
    });

    dispatchThrough({ type: "test/branch-list-loaded" });

    expect(dispatchMock).toHaveBeenCalledWith(
      userInfoRequested({ userIds: ["creator-1"] })
    );
  });

  it("requests nothing when the creator is already resolved", () => {
    afterState = createMockState({
      branches: [personalBranch("p1", "creator-1")],
      users: { "creator-1": { name: "Alice" } },
    });

    dispatchThrough({ type: "test/branch-list-loaded" });

    expect(dispatchMock).not.toHaveBeenCalled();
  });

  it("does not re-request an in-flight creator on a second unrelated action", () => {
    afterState = createMockState({
      branches: [personalBranch("p1", "creator-1")],
    });
    dispatchThrough({ type: "test/branch-list-loaded" });
    expect(dispatchMock).toHaveBeenCalledTimes(1);
    dispatchMock.mockClear();

    beforeState = afterState;
    afterState = createMockState({
      branches: [personalBranch("p1", "creator-1")],
    });
    dispatchThrough({ type: "test/unrelated" });

    expect(dispatchMock).not.toHaveBeenCalled();
  });

  it("requests an owner's creator once a filter toggle reveals their branch", () => {
    beforeState = createMockState({
      branches: [personalBranch("p1", "creator-1")],
      filters: {
        showAllPersonalBranches: false,
        shownPersonalBranchOwners: [],
      },
    });
    afterState = createMockState({
      branches: [personalBranch("p1", "creator-1")],
      filters: {
        showAllPersonalBranches: false,
        shownPersonalBranchOwners: ["creator-1"],
      },
    });

    dispatchThrough({ type: "test/filter-toggle" });

    expect(dispatchMock).toHaveBeenCalledWith(
      userInfoRequested({ userIds: ["creator-1"] })
    );
  });

  it("never requests a filtered-out owner's creator", () => {
    afterState = createMockState({
      branches: [personalBranch("p1", "creator-1")],
      filters: {
        showAllPersonalBranches: false,
        shownPersonalBranchOwners: [],
      },
    });

    dispatchThrough({ type: "test/branch-list-loaded" });

    expect(dispatchMock).not.toHaveBeenCalled();
  });

  it("never requests creators for non-personal branches", () => {
    afterState = createMockState({
      branches: [defaultBranch("b1")],
    });

    dispatchThrough({ type: "test/branch-list-loaded" });

    expect(dispatchMock).not.toHaveBeenCalled();
  });

  it("clears the cache on branchListRequested so a fresh session re-requests the same creator", () => {
    afterState = createMockState({
      branches: [personalBranch("p1", "creator-1")],
    });
    dispatchThrough({ type: "test/branch-list-loaded" });
    expect(dispatchMock).toHaveBeenCalledTimes(1);
    dispatchMock.mockClear();

    beforeState = afterState;
    afterState = createMockState();
    dispatchThrough(branchListRequested());
    expect(dispatchMock).not.toHaveBeenCalled();

    beforeState = createMockState();
    afterState = createMockState({
      branches: [personalBranch("p1", "creator-1")],
    });
    dispatchThrough({ type: "test/branch-list-loaded-again" });

    expect(dispatchMock).toHaveBeenCalledWith(
      userInfoRequested({ userIds: ["creator-1"] })
    );
  });

  it("is a no-op when the tracked slices did not change", () => {
    const shared = createMockState({
      branches: [personalBranch("p1", "creator-1")],
    });
    beforeState = shared;
    afterState = shared;

    dispatchThrough({ type: "test/unrelated" });

    expect(dispatchMock).not.toHaveBeenCalled();
  });

  it("requests the creator of the user's own personal branch once currentUserId reveals it", () => {
    beforeState = createMockState({
      branches: [personalBranch("p1", "me")],
      filters: {
        showAllPersonalBranches: false,
        shownPersonalBranchOwners: [],
      },
    });
    afterState = {
      ...beforeState,
      usersSlice: { ...beforeState.usersSlice, currentUserId: "me" },
    };

    dispatchThrough({ type: "test/current-user-resolved" });

    expect(dispatchMock).toHaveBeenCalledWith(
      userInfoRequested({ userIds: ["me"] })
    );
  });

  it("requests every author key of revisions in a history batch", () => {
    dispatchThrough(
      loreRevisionHistoryBatch({
        entries: [
          historyEntry("r1", {
            "committed-by": "committer",
            "created-by": "creator",
          }),
          historyEntry("r2", {
            "reviewed-by": "reviewer",
            "merged-by": "merger",
          }),
        ],
      })
    );

    expect(dispatchMock).toHaveBeenCalledWith(
      userInfoRequested({
        userIds: ["committer", "creator", "reviewer", "merger"],
      })
    );
  });

  it("requests authors of a parent-resolution batch", () => {
    dispatchThrough(
      loreRevisionHistoryBatch({
        entries: [historyEntry("r1", { "committed-by": "bridge-author" })],
        isParentResolution: true,
      })
    );

    expect(dispatchMock).toHaveBeenCalledWith(
      userInfoRequested({ userIds: ["bridge-author"] })
    );
  });

  it("does not request batch authors that are already resolved", () => {
    afterState = createMockState({ users: { committer: { name: "Alice" } } });

    dispatchThrough(
      loreRevisionHistoryBatch({
        entries: [historyEntry("r1", { "committed-by": "committer" })],
      })
    );

    expect(dispatchMock).not.toHaveBeenCalled();
  });

  it("does not re-request an author already requested by an earlier batch", () => {
    dispatchThrough(
      loreRevisionHistoryBatch({
        entries: [historyEntry("r1", { "committed-by": "committer" })],
      })
    );
    dispatchMock.mockClear();

    dispatchThrough(
      loreRevisionHistoryBatch({
        entries: [historyEntry("r2", { "committed-by": "committer" })],
      })
    );

    expect(dispatchMock).not.toHaveBeenCalled();
  });

  it("batches missing creators and authors into a single request", () => {
    afterState = createMockState({
      branches: [personalBranch("p1", "creator-1")],
    });

    dispatchThrough(
      loreRevisionHistoryBatch({
        entries: [historyEntry("r1", { "committed-by": "committer" })],
      })
    );

    expect(dispatchMock).toHaveBeenCalledTimes(1);
    expect(dispatchMock).toHaveBeenCalledWith(
      userInfoRequested({ userIds: ["committer", "creator-1"] })
    );
  });
});

interface ISendCall {
  commandId: string;
  commandName: string;
  args?: unknown;
}

const createFakeIpcProvider = () => {
  const listeners: ((payload: IpcCallbackPayload) => void)[] = [];
  const sendCalls: ISendCall[] = [];
  const provider: IIpcProvider = {
    send(commandId, commandName, args) {
      sendCalls.push({ commandId, commandName, args });
    },
    on(cb) {
      listeners.push(cb);
    },
  };
  const emit = (commandId: string, tag: LoreEventTag, data: unknown) => {
    const payload = {
      commandName: "lore:event",
      commandId,
      event: { tag, data },
    } as LoreCallbackPayload;
    for (const listener of listeners) listener(payload);
  };
  return { provider, sendCalls, emit };
};

describe("user resolution through the real store", () => {
  let ipc: ReturnType<typeof createFakeIpcProvider>;
  let store: ReturnType<typeof createStoreWithIpcProvider>;

  beforeEach(() => {
    vi.useFakeTimers();
    pendingUserInfoRequests.clear();
    ipc = createFakeIpcProvider();
    store = createStoreWithIpcProvider(ipc.provider);
    store.dispatch(branchListRequested());
    ipc.sendCalls.length = 0;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const userInfoSends = () =>
    ipc.sendCalls.filter((c) => c.commandName === LoreCommands.USER_INFO);

  const loadBranch = (
    branchId: string,
    revisions: { id: string; metadata: Record<string, string> }[],
    { drain = true }: { drain?: boolean } = {}
  ) => {
    store.dispatch(
      revisionHistoryRequested({
        branchId,
        onlyLocal: true,
        length: DATED_FETCH_CAP,
      })
    );
    const { commandId } = ipc.sendCalls.findLast(
      (c) => c.commandName === LoreCommands.REVISION_HISTORY
    )!;
    for (const { id, metadata } of revisions) {
      ipc.emit(commandId, LoreEventTag.REVISION_HISTORY_ENTRY, {
        revision: id,
        revisionNumber: 1,
        parent: ["", ""],
      });
      for (const [key, value] of Object.entries({
        branch: branchId,
        ...metadata,
      })) {
        ipc.emit(commandId, LoreEventTag.METADATA, {
          key,
          value: { data: value },
        });
      }
    }
    ipc.emit(commandId, LoreEventTag.COMPLETE, {});
    if (drain) vi.advanceTimersByTime(ARRIVAL_FLUSH_INTERVAL_MS);
  };

  it("requests each revision author exactly once across branches with overlapping authors", () => {
    loadBranch("b1", [
      { id: "r1", metadata: { "committed-by": "alice" } },
      { id: "r2", metadata: { "merged-by": "bob", "created-by": "alice" } },
    ]);
    loadBranch("b2", [
      { id: "r3", metadata: { "committed-by": "bob" } },
      { id: "r4", metadata: { "reviewed-by": "carol" } },
    ]);

    expect(userInfoSends().map((c) => c.args)).toEqual([
      { Ids: ["alice", "bob"] },
      { Ids: ["carol"] },
    ]);
  });

  it("sends one USER_INFO for authors of branches buffered into the same arrival flush", () => {
    loadBranch("b1", [{ id: "r1", metadata: { "committed-by": "alice" } }], {
      drain: false,
    });
    loadBranch("b2", [{ id: "r2", metadata: { "committed-by": "bob" } }]);

    expect(userInfoSends().map((c) => c.args)).toEqual([
      { Ids: ["alice", "bob"] },
    ]);
  });

  it("requests and stores authors whose ids match Object.prototype members", () => {
    loadBranch("b1", [
      { id: "r1", metadata: { "committed-by": "toString" } },
      { id: "r2", metadata: { "committed-by": "constructor" } },
    ]);

    expect(userInfoSends().map((c) => c.args)).toEqual([
      { Ids: ["toString", "constructor"] },
    ]);

    const [{ commandId }] = userInfoSends();
    ipc.emit(commandId, LoreEventTag.AUTH_USER_INFO, {
      id: "toString",
      name: "Tess",
    });
    expect(store.getState().usersSlice.list["toString"]).toEqual({
      name: "Tess",
      isUnresolved: undefined,
    });
  });

  it("caches authors of an errored USER_INFO as unresolved and never re-requests them", () => {
    loadBranch("b1", [{ id: "r1", metadata: { "committed-by": "ghost" } }]);
    const [{ commandId }] = userInfoSends();
    ipc.emit(commandId, LoreEventTag.COMPLETE, { status: 1 });

    loadBranch("b2", [{ id: "r2", metadata: { "committed-by": "ghost" } }]);

    expect(userInfoSends()).toHaveLength(1);
    expect(store.getState().usersSlice.list.ghost?.isUnresolved).toBe(true);
  });
});
