// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreBranchLocation, LoreEventTag } from "@lore-vcs/sdk/types/enums";

import reducer, {
  initialState,
  loreBranchListBegin,
  loreBranchListEnd,
  loreBranchListEntries,
  REMOTE_GRACE_MS,
} from "./branchesSlice";
import { loreBranchArchive } from "../actions/loreBranchArchive";
import { loreBranchCreate } from "../actions/loreBranchCreate";
import { loreBranchList } from "../actions/loreBranchList";
import { loreBranchPush } from "../actions/loreBranchPush";

import type {
  LoreBranchListEntryEventData,
  LoreEventTagLoreEventMap,
} from "@lore-vcs/sdk/types/events";

const repoId = "repo-1";
const metadata = { repositoryId: repoId };
const T0 = 1_700_000_000_000;

const local = (id: string, name: string) =>
  ({
    id,
    name,
    location: LoreBranchLocation.LOCAL,
  }) as unknown as LoreBranchListEntryEventData;

const seeded = () => ({
  ...initialState,
  selectedBranchId: "b-new",
  list: {
    [repoId]: {
      local: { "b-new": local("b-new", "feature/new") },
      remote: {},
      isListingBranches: false,
    },
  },
});

const pushed = (state: ReturnType<typeof seeded>) => {
  vi.spyOn(Date, "now").mockReturnValue(T0);
  const next = reducer(state, {
    type: loreBranchPush.fulfilled.type,
    meta: { arg: { repositoryId: repoId, branch: "feature/new" } },
  });
  vi.mocked(Date.now).mockRestore();
  return next;
};

const streamList = (
  state: ReturnType<typeof seeded>,
  loc: "local" | "remote",
  returned: string[],
  now: number,
  requestId: string
) => {
  const location =
    loc === "local" ? LoreBranchLocation.LOCAL : LoreBranchLocation.REMOTE;
  const stages = [
    {
      type: loreBranchList.pending.type,
      meta: {
        arg: { repositoryId: repoId, location: loc },
        requestId,
      },
    },
    loreBranchListBegin({
      commandId: requestId,
      metadata,
      event: {
        tag: LoreEventTag.BRANCH_LIST_BEGIN,
        data: { location },
      } as unknown as LoreEventTagLoreEventMap[LoreEventTag.BRANCH_LIST_BEGIN],
    }),
    loreBranchListEntries({
      commandId: requestId,
      metadata,
      events: returned.map((id) => ({
        data: { id, name: id === "b-new" ? "feature/new" : id, location },
      })),
    } as unknown as Parameters<typeof loreBranchListEntries>[0]),
    loreBranchListEnd(
      {
        commandId: requestId,
        metadata,
        event: {
          tag: LoreEventTag.BRANCH_LIST_END,
          data: { location },
        } as unknown as LoreEventTagLoreEventMap[LoreEventTag.BRANCH_LIST_END],
      },
      now
    ),
  ];
  return stages.reduce(
    (acc, action) => reducer(acc, action as Parameters<typeof reducer>[1]),
    state
  );
};

const remoteListing = (
  state: ReturnType<typeof seeded>,
  returned: string[],
  now: number
) => streamList(state, "remote", returned, now, "R");

describe("branchesSlice recently added remote branches", () => {
  afterEach(() => vi.restoreAllMocks());

  it("remote END keeps a just-pushed branch it did not return", () => {
    const next = remoteListing(pushed(seeded()), [], T0 + 1000);

    expect(next.list[repoId].remote["b-new"]).toBeDefined();
  });

  it("remote END prunes it once grace expired", () => {
    const next = remoteListing(pushed(seeded()), [], T0 + REMOTE_GRACE_MS);

    expect(next.list[repoId].remote["b-new"]).toBeUndefined();
    expect(next.list[repoId].recentRemoteIds?.["b-new"]).toBeUndefined();
  });

  it("a listing that returns the branch clears its grace entry", () => {
    const next = remoteListing(pushed(seeded()), ["b-new"], T0 + 1000);

    expect(next.list[repoId].remote["b-new"]).toBeDefined();
    expect(next.list[repoId].recentRemoteIds?.["b-new"]).toBeUndefined();
  });

  it("create does not add the new branch to remote", () => {
    const empty = {
      ...initialState,
      list: {
        [repoId]: { local: {}, remote: {}, isListingBranches: false },
      },
    } as ReturnType<typeof seeded>;
    const created = reducer(empty, {
      type: loreBranchCreate.fulfilled.type,
      payload: undefined,
      meta: { arg: { repositoryId: repoId, branch: "feature/new" } },
    });
    const afterLocal = streamList(created, "local", ["b-new"], T0, "L");

    expect(afterLocal.list[repoId].local["b-new"]).toBeDefined();
    expect(afterLocal.list[repoId].remote).toEqual({});
    expect(afterLocal.list[repoId].recentRemoteIds).toBeUndefined();
  });

  describe("archived branches", () => {
    const withRemote = () => {
      const base = seeded();
      base.list[repoId].remote = {
        "b-new": { ...local("b-new", "feature/new"), location: 1 },
      } as never;
      return base;
    };
    const archived = (state: ReturnType<typeof seeded>) => {
      vi.spyOn(Date, "now").mockReturnValue(T0);
      const next = reducer(state, {
        type: loreBranchArchive.fulfilled.type,
        meta: {
          requestId: "A",
          arg: { repositoryId: repoId, branch: "feature/new" },
        },
      });
      vi.mocked(Date.now).mockRestore();
      return next;
    };
    const listAt = (state: ReturnType<typeof seeded>, now: number) => {
      vi.spyOn(Date, "now").mockReturnValue(now);
      const next = remoteListing(state, ["b-new"], now);
      vi.mocked(Date.now).mockRestore();
      return next;
    };

    it("archive removes the branch from remote at once", () => {
      const next = archived(withRemote());

      expect(next.list[repoId].remote["b-new"]).toBeUndefined();
    });

    it("a remote listing within the grace period does not re-add an archived branch", () => {
      const next = listAt(archived(withRemote()), T0 + 1000);

      expect(next.list[repoId].remote["b-new"]).toBeUndefined();
      expect(next.list[repoId].recentlyArchivedRemoteIds?.["b-new"]).toBe(T0);
    });

    it("after the grace period a remote listing that includes it adds it back", () => {
      const next = listAt(archived(withRemote()), T0 + REMOTE_GRACE_MS);

      expect(next.list[repoId].remote["b-new"]).toBeDefined();
      expect(
        next.list[repoId].recentlyArchivedRemoteIds?.["b-new"]
      ).toBeUndefined();
    });

    it("restoring an archived branch clears its archived entry", () => {
      const next = reducer(archived(withRemote()), {
        type: loreBranchCreate.fulfilled.type,
        payload: undefined,
        meta: {
          arg: { repositoryId: repoId, branch: "feature/new", id: "b-new" },
        },
      });

      expect(
        next.list[repoId].recentlyArchivedRemoteIds?.["b-new"]
      ).toBeUndefined();
    });

    it("a re-push after archive keeps the branch in later remote listings", () => {
      const repushed = pushed(archived(withRemote()));
      const next = listAt(repushed, T0 + 1000);

      expect(next.list[repoId].remote["b-new"]).toBeDefined();
      expect(
        next.list[repoId].recentlyArchivedRemoteIds?.["b-new"]
      ).toBeUndefined();
    });

    it("a listing without the branch drops its archived entry", () => {
      const next = remoteListing(archived(withRemote()), [], T0 + 1000);

      expect(
        next.list[repoId].recentlyArchivedRemoteIds?.["b-new"]
      ).toBeUndefined();
    });
  });
});
