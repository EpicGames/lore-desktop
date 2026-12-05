// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreBranchLocation, LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { sliceTester } from "@renderer/utils/sliceTester";

import reducer, {
  initialState,
  setCreateBranchError,
  setMergingBranch,
  setSwitchingBranch,
  loreBranchListBegin,
  loreBranchListEnd,
  loreBranchListEntries,
} from "./branchesSlice";
import { loreBranchArchive } from "../actions/loreBranchArchive";
import { loreBranchCreate } from "../actions/loreBranchCreate";
import {
  loreBranchList,
  loreBranchListStarted,
} from "../actions/loreBranchList";
import { loreBranchMerge } from "../actions/loreBranchMerge";
import { loreBranchPush } from "../actions/loreBranchPush";
import { loreBranchSwitch } from "../actions/loreBranchSwitch";
import { loreLoadRepository } from "../actions/loreLoadRepository";

import type { BranchListMetadata } from "../actions/loreBranchList";
import type {
  LoreBranchListEntryEventData,
  LoreEventTagLoreEventMap,
} from "@lore-vcs/sdk/types/events";

const repoId = "repo-1";

const metadata: BranchListMetadata = {
  repositoryId: repoId,
};

// The queue ran the listing; the latest started one owns the location.
const started = (commandId: string, location: "local" | "remote" = "local") =>
  loreBranchListStarted({ repositoryId: repoId, location, commandId });

const branchEntryDefaults = {
  location: LoreBranchLocation.LOCAL,
  category: "feature",
  latest: "bafae0f3c21d7ac9ed20e3191b1220cf4b57a567",
  stack: [],
  creator: "user-hash",
  created: 1728900000000,
};

describe("branchesSlice", () => {
  const test = sliceTester(reducer);

  it("setCreateBranchError updates createBranchError", () => {
    test(initialState, setCreateBranchError("err"), {
      ...initialState,
      createBranchError: "err",
    });

    test(
      { ...initialState, createBranchError: "err" },
      setCreateBranchError(null),
      {
        ...initialState,
        createBranchError: null,
      }
    );
  });

  it("drops archived (locally-deleted) entries so tombstones never enter the live slice", () => {
    const archivedEntry: LoreBranchListEntryEventData = {
      id: "archived-id",
      name: "gone",
      location: LoreBranchLocation.LOCAL,
      category: "feature",
      latest: "bafae0f3c21d7ac9ed20e3191b1220cf4b57a567",
      stack: [],
      creator: "user-hash",
      created: 1728900000000,
      isCurrent: false,
      archived: true,
    };

    const next = reducer(
      initialState,
      loreBranchListEntries({
        commandId: "c1",
        metadata,
        events: [
          {
            tag: LoreEventTag.BRANCH_LIST_ENTRY,
            tagName: "branchListEntry",
            userContext: 0,
            data: archivedEntry,
          } as LoreEventTagLoreEventMap[LoreEventTag.BRANCH_LIST_ENTRY],
        ],
      })
    );

    expect(next.list[repoId]).toBeUndefined();
  });

  it("Full path, begin listing, entries for local and remote, fulfilled action", () => {
    const pendingState = reducer(initialState, {
      type: loreBranchList.pending.type,
      meta: { arg: { repositoryId: repoId }, requestId: "c1" },
    });

    const branchListEntryData: LoreBranchListEntryEventData = {
      id: "branch-id",
      name: "feature/improve-ui",
      location: LoreBranchLocation.LOCAL,
      category: "feature",
      latest: "bafae0f3c21d7ac9ed20e3191b1220cf4b57a567",
      stack: [
        {
          branch: "ctx-main",
          revision: "1b2a7e9a7fae5010e62c5e49364b64d3ad3e9d0e",
        },
      ],
      creator: "user-hash",
      created: 1728900000000,
      isCurrent: false,
    };

    const s1 = reducer(
      pendingState,
      loreBranchListBegin({
        commandId: "c1",
        metadata,
        event: {
          tag: LoreEventTag.BRANCH_LIST_BEGIN,
          tagName: "branchListBegin",
          userContext: 0,
          data: { location: LoreBranchLocation.LOCAL },
        } as LoreEventTagLoreEventMap[LoreEventTag.BRANCH_LIST_BEGIN],
      })
    );

    const s2 = reducer(
      s1,
      loreBranchListEntries({
        commandId: "c1",
        metadata,
        events: [
          {
            tag: LoreEventTag.BRANCH_LIST_ENTRY,
            tagName: "branchListEntry",
            userContext: 0,
            data: branchListEntryData,
          } as LoreEventTagLoreEventMap[LoreEventTag.BRANCH_LIST_ENTRY],
        ],
      })
    );

    const s3 = reducer(
      s2,
      loreBranchListEntries({
        commandId: "c1",
        metadata,
        events: [
          {
            tag: LoreEventTag.BRANCH_LIST_ENTRY,
            tagName: "branchListEntry",
            userContext: 0,
            data: {
              ...branchListEntryData,
              id: "branch-id-2",
              location: LoreBranchLocation.REMOTE,
            },
          } as LoreEventTagLoreEventMap[LoreEventTag.BRANCH_LIST_ENTRY],
        ],
      })
    );

    const s4 = reducer(
      s3,
      loreBranchListEnd({
        commandId: "c1",
        metadata,
        event: {
          tag: LoreEventTag.BRANCH_LIST_END,
          tagName: "branchListEnd",
          userContext: 0,
          data: { location: LoreBranchLocation.LOCAL },
        } as LoreEventTagLoreEventMap[LoreEventTag.BRANCH_LIST_END],
      })
    );

    const s5 = reducer(
      s4,
      loreBranchListEnd({
        commandId: "c1",
        metadata,
        event: {
          tag: LoreEventTag.BRANCH_LIST_END,
          tagName: "branchListEnd",
          userContext: 0,
          data: { location: LoreBranchLocation.REMOTE },
        } as LoreEventTagLoreEventMap[LoreEventTag.BRANCH_LIST_END],
      })
    );

    const fulfilledAction = {
      type: loreBranchList.fulfilled.type,
      // requestId is the stream's commandId; "c1" owns the fold above.
      meta: { arg: { repositoryId: repoId }, requestId: "c1" },
      payload: undefined,
    } as const;

    const finalState = reducer(s5, fulfilledAction);

    expect(finalState.list[repoId].isListingBranches).toBe(false);
    expect(finalState.list[repoId].local).toEqual({
      [branchListEntryData.id]: branchListEntryData,
    });
    expect(finalState.list[repoId].remote).toEqual({
      ["branch-id-2"]: {
        ...branchListEntryData,
        id: "branch-id-2",
        location: LoreBranchLocation.REMOTE,
      },
    });
  });

  describe("refresh that changes nothing", () => {
    const entry = (
      overrides: Partial<LoreBranchListEntryEventData> = {}
    ): LoreBranchListEntryEventData => ({
      id: "b1",
      name: "main",
      location: LoreBranchLocation.LOCAL,
      category: "feature",
      latest: "aaaa",
      stack: [{ branch: "ctx", revision: "1111" }],
      creator: "user-hash",
      created: 1728900000000,
      isCurrent: false,
      ...overrides,
    });

    // One full local listing, as the stream delivers it.
    const refresh = (
      state: typeof initialState,
      commandId: string,
      entries: LoreBranchListEntryEventData[]
    ) => {
      let next = reducer(state, {
        type: loreBranchList.pending.type,
        meta: { arg: { repositoryId: repoId }, requestId: commandId },
      });
      next = reducer(next, started(commandId));
      next = reducer(
        next,
        loreBranchListBegin({
          commandId,
          metadata,
          event: {
            tag: LoreEventTag.BRANCH_LIST_BEGIN,
            tagName: "branchListBegin",
            userContext: 0,
            data: { location: LoreBranchLocation.LOCAL },
          } as LoreEventTagLoreEventMap[LoreEventTag.BRANCH_LIST_BEGIN],
        })
      );
      next = reducer(
        next,
        loreBranchListEntries({
          commandId,
          metadata,
          events: entries.map(
            (data) =>
              ({
                tag: LoreEventTag.BRANCH_LIST_ENTRY,
                tagName: "branchListEntry",
                userContext: 0,
                data,
              }) as LoreEventTagLoreEventMap[LoreEventTag.BRANCH_LIST_ENTRY]
          ),
        })
      );
      return reducer(
        next,
        loreBranchListEnd({
          commandId,
          metadata,
          event: {
            tag: LoreEventTag.BRANCH_LIST_END,
            tagName: "branchListEnd",
            userContext: 0,
            data: { location: LoreBranchLocation.LOCAL },
          } as LoreEventTagLoreEventMap[LoreEventTag.BRANCH_LIST_END],
        })
      );
    };

    it("keeps the location map and every entry object", () => {
      const first = refresh(initialState, "c1", [
        entry(),
        entry({ id: "b2", name: "dev" }),
      ]);
      const second = refresh(first, "c2", [
        entry(),
        entry({ id: "b2", name: "dev" }),
      ]);

      expect(second.list[repoId].local).toBe(first.list[repoId].local);
    });

    it("replaces only the entry that changed", () => {
      const first = refresh(initialState, "c1", [
        entry(),
        entry({ id: "b2", name: "dev" }),
      ]);
      const second = refresh(first, "c2", [
        entry({ latest: "bbbb" }),
        entry({ id: "b2", name: "dev" }),
      ]);

      expect(second.list[repoId].local).not.toBe(first.list[repoId].local);
      expect(second.list[repoId].local.b1.latest).toBe("bbbb");
      expect(second.list[repoId].local.b2).toBe(first.list[repoId].local.b2);
    });
  });

  it("loreBranchList.pending initializes repo entry and sets isListingBranches=true", () => {
    const pendingAction = {
      type: loreBranchList.pending.type,
      meta: {
        arg: { repositoryId: repoId, location: "local" },
        requestId: "req-1",
      },
    };

    test(initialState, pendingAction, {
      ...initialState,
      list: {
        [repoId]: {
          local: {},
          remote: {},
          isListingBranches: true,
          pendingBranchListCommandIds: { "req-1": "local" },
          listStatus: {
            local: {
              listing: true,
              completedOnce: false,
              error: null,
              listedAt: null,
            },
            remote: {
              listing: false,
              completedOnce: false,
              error: null,
              listedAt: null,
            },
          },
        },
      },
    });
  });

  describe("hasCompletedBranchList", () => {
    const pendingState = reducer(initialState, {
      type: loreBranchList.pending.type,
      meta: { arg: { repositoryId: repoId } },
    });

    it("is unset while the first list is still in flight", () => {
      expect(pendingState.list[repoId].hasCompletedBranchList).toBeUndefined();
    });

    it("loreBranchList.fulfilled sets it", () => {
      const next = reducer(pendingState, {
        type: loreBranchList.fulfilled.type,
        meta: { arg: { repositoryId: repoId } },
        payload: undefined,
      });

      expect(next.list[repoId].hasCompletedBranchList).toBe(true);
    });

    it("loreBranchList.rejected sets it too, so a failed first list releases waiters", () => {
      const next = reducer(pendingState, {
        type: loreBranchList.rejected.type,
        meta: { arg: { repositoryId: repoId } },
        error: { message: "boom" },
      });

      expect(next.list[repoId].hasCompletedBranchList).toBe(true);
    });

    // The gate opens on the settlement that leaves no active stream (the latest
    // started per location); hasCompletedBranchList follows it, except after a
    // cancelled stream whose list is partial.
    describe("stream ownership", () => {
      const beginLocal = (commandId: string) =>
        loreBranchListBegin({
          commandId,
          metadata,
          event: {
            tag: LoreEventTag.BRANCH_LIST_BEGIN,
            tagName: "branchListBegin",
            userContext: 0,
            data: { location: LoreBranchLocation.LOCAL },
          } as LoreEventTagLoreEventMap[LoreEventTag.BRANCH_LIST_BEGIN],
        });

      const endLocal = (commandId: string) =>
        loreBranchListEnd({
          commandId,
          metadata,
          event: {
            tag: LoreEventTag.BRANCH_LIST_END,
            tagName: "branchListEnd",
            userContext: 0,
            data: { location: LoreBranchLocation.LOCAL },
          } as LoreEventTagLoreEventMap[LoreEventTag.BRANCH_LIST_END],
        });

      const pendingFor = (requestId: string) => ({
        type: loreBranchList.pending.type,
        meta: { arg: { repositoryId: repoId }, requestId },
      });

      // A started the fold, B superseded it and is still streaming.
      const contendedState = [
        pendingFor("A"),
        pendingFor("B"),
        started("A"),
        beginLocal("A"),
        started("B"),
        beginLocal("B"),
      ].reduce(
        (state, action) =>
          reducer(state, action as Parameters<typeof reducer>[1]),
        initialState
      );

      const settle = (
        state: typeof contendedState,
        type: string,
        requestId: string,
        error?: { name?: string; message?: string }
      ) =>
        reducer(state, {
          type,
          meta: { arg: { repositoryId: repoId }, requestId },
          error,
        });

      it("a superseded stream's fulfilled leaves the gate closed", () => {
        const next = settle(contendedState, loreBranchList.fulfilled.type, "A");

        expect(next.list[repoId].hasCompletedBranchList).toBeUndefined();
        expect(next.list[repoId].isListingBranches).toBe(true);
      });

      it("the owning stream's fulfilled opens the gate after its END", () => {
        const next = settle(
          reducer(contendedState, endLocal("B")),
          loreBranchList.fulfilled.type,
          "B"
        );

        expect(next.list[repoId].hasCompletedBranchList).toBe(true);
        expect(next.list[repoId].isListingBranches).toBe(false);
      });

      it("an aborted owner leaves the gate closed — its list is partial", () => {
        const next = settle(contendedState, loreBranchList.rejected.type, "B", {
          name: "AbortError",
          message: "Aborted",
        });

        expect(next.list[repoId].hasCompletedBranchList).toBeUndefined();
        expect(next.list[repoId].isListingBranches).toBe(false);
      });

      it("a genuinely failed owner still opens the gate", () => {
        const next = settle(contendedState, loreBranchList.rejected.type, "B", {
          message: "boom",
        });

        expect(next.list[repoId].hasCompletedBranchList).toBe(true);
        expect(next.list[repoId].isListingBranches).toBe(false);
      });

      it("opens the gate when no stream claimed a location (cache hit)", () => {
        const next = settle(pendingState, loreBranchList.fulfilled.type, "C");

        expect(next.list[repoId].hasCompletedBranchList).toBe(true);
        expect(next.list[repoId].isListingBranches).toBe(false);
      });

      it("a joiner settling cannot open the gate under the stream it joined", () => {
        const next = settle(contendedState, loreBranchList.fulfilled.type, "J");

        expect(next.list[repoId].hasCompletedBranchList).toBeUndefined();
        expect(next.list[repoId].isListingBranches).toBe(true);
      });

      it("a joiner rejecting leaves the gate to the owner's own rejection", () => {
        const joinerAborted = settle(
          contendedState,
          loreBranchList.rejected.type,
          "J",
          { name: "AbortError", message: "Aborted" }
        );
        expect(joinerAborted.list[repoId].isListingBranches).toBe(true);

        const ownerAborted = settle(
          joinerAborted,
          loreBranchList.rejected.type,
          "B",
          { name: "AbortError", message: "Aborted" }
        );
        expect(ownerAborted.list[repoId].isListingBranches).toBe(false);
        expect(
          ownerAborted.list[repoId].hasCompletedBranchList
        ).toBeUndefined();
      });

      it("releases the gate once the superseding stream reaches its own END", () => {
        const afterSuperseded = settle(
          contendedState,
          loreBranchList.fulfilled.type,
          "A"
        );
        expect(afterSuperseded.list[repoId].isListingBranches).toBe(true);

        const afterOwnerEnd = reducer(afterSuperseded, endLocal("B"));
        const settled = settle(
          afterOwnerEnd,
          loreBranchList.fulfilled.type,
          "B"
        );

        expect(settled.list[repoId].isListingBranches).toBe(false);
        expect(settled.list[repoId].hasCompletedBranchList).toBe(true);
      });
    });

    // loreQueue serves a non-forced dispatch without running fn() when a call
    // for the key is in flight (joiner) or its result is cached (< 60s), so
    // such a dispatch emits no BEGIN and owns no commandId.
    describe("settlements of a dispatch that ran no stream", () => {
      const pending = (requestId: string) => ({
        type: loreBranchList.pending.type,
        meta: { arg: { repositoryId: repoId }, requestId },
      });

      const begin = (commandId: string) =>
        loreBranchListBegin({
          commandId,
          metadata,
          event: {
            tag: LoreEventTag.BRANCH_LIST_BEGIN,
            tagName: "branchListBegin",
            userContext: 0,
            data: { location: LoreBranchLocation.LOCAL },
          } as LoreEventTagLoreEventMap[LoreEventTag.BRANCH_LIST_BEGIN],
        });

      const end = (commandId: string) =>
        loreBranchListEnd({
          commandId,
          metadata,
          event: {
            tag: LoreEventTag.BRANCH_LIST_END,
            tagName: "branchListEnd",
            userContext: 0,
            data: { location: LoreBranchLocation.LOCAL },
          } as LoreEventTagLoreEventMap[LoreEventTag.BRANCH_LIST_END],
        });

      const fulfilled = (requestId: string) => ({
        type: loreBranchList.fulfilled.type,
        meta: { arg: { repositoryId: repoId }, requestId },
      });

      const rejected = (
        requestId: string,
        error: { name?: string; message?: string }
      ) => ({
        type: loreBranchList.rejected.type,
        meta: { arg: { repositoryId: repoId }, requestId },
        error,
      });

      const run = (actions: { type: string }[]) =>
        actions.reduce(
          (state, action) =>
            reducer(state, action as Parameters<typeof reducer>[1]),
          initialState
        );

      // The reported bug: switching branch from the Branch Explorer refetches,
      // the refetch is served from the cache, and the dropdown stays empty with
      // nothing left to release the flag.
      it("a cache hit after a completed stream does not strand isListingBranches", () => {
        const afterOwner = run([
          pending("A"),
          started("A"),
          begin("A"),
          end("A"),
          fulfilled("A"),
        ]);
        expect(afterOwner.list[repoId].isListingBranches).toBe(false);

        const whileCacheHitPending = reducer(afterOwner, pending("B"));
        expect(whileCacheHitPending.list[repoId].isListingBranches).toBe(true);

        const settled = reducer(whileCacheHitPending, fulfilled("B"));
        expect(settled.list[repoId].isListingBranches).toBe(false);
        expect(settled.list[repoId].hasCompletedBranchList).toBe(true);
      });

      it("releases the flag when the joiner settles after its owner", () => {
        const settled = run([
          pending("A"),
          started("A"),
          begin("A"),
          pending("J"),
          end("A"),
          fulfilled("A"),
          fulfilled("J"),
        ]);

        expect(settled.list[repoId].isListingBranches).toBe(false);
        expect(settled.list[repoId].hasCompletedBranchList).toBe(true);
      });

      it("releases the flag when the joiner settles before its owner", () => {
        const afterJoiner = run([
          pending("A"),
          started("A"),
          begin("A"),
          pending("J"),
          end("A"),
          fulfilled("J"),
        ]);
        expect(afterJoiner.list[repoId].isListingBranches).toBe(false);
        expect(afterJoiner.list[repoId].hasCompletedBranchList).toBe(true);

        const afterOwner = reducer(afterJoiner, fulfilled("A"));
        expect(afterOwner.list[repoId].isListingBranches).toBe(false);
      });

      it("keeps the gate closed when a forced stream is still delivering", () => {
        const whileForcedStreams = run([
          pending("A"),
          started("A"),
          begin("A"),
          pending("J"),
          pending("B"),
          end("A"),
          started("B"),
          begin("B"),
          fulfilled("A"),
          fulfilled("J"),
        ]);
        expect(whileForcedStreams.list[repoId].isListingBranches).toBe(true);
        expect(
          whileForcedStreams.list[repoId].hasCompletedBranchList
        ).toBeUndefined();

        const settled = reducer(
          reducer(whileForcedStreams, end("B")),
          fulfilled("B")
        );
        expect(settled.list[repoId].isListingBranches).toBe(false);
        expect(settled.list[repoId].hasCompletedBranchList).toBe(true);
      });

      it("closes the gate again when a forced stream begins after a cache hit settled", () => {
        const afterFirstList = run([
          pending("A"),
          started("A"),
          begin("A"),
          end("A"),
          fulfilled("A"),
        ]);
        // Forced B is queued; cache-served C settles before B's BEGIN arrives.
        const afterCacheHit = reducer(
          reducer(reducer(afterFirstList, pending("B")), pending("C")),
          fulfilled("C")
        );
        expect(afterCacheHit.list[repoId].isListingBranches).toBe(false);

        const whileForcedStreams = reducer(
          reducer(afterCacheHit, started("B")),
          begin("B")
        );
        expect(whileForcedStreams.list[repoId].isListingBranches).toBe(true);

        const settled = reducer(
          reducer(whileForcedStreams, end("B")),
          fulfilled("B")
        );
        expect(settled.list[repoId].isListingBranches).toBe(false);
      });

      // awaitLoreInvoke can reject before the stream starts (no BEGIN, so no
      // commandId of this dispatch's own), while an earlier completed stream's
      // owner id is still recorded against the location.
      it("a failure before BEGIN releases the flag despite a stale recorded owner", () => {
        const afterFirstList = run([
          pending("A"),
          started("A"),
          begin("A"),
          end("A"),
          fulfilled("A"),
        ]);
        expect(afterFirstList.list[repoId].branchListCommandIds).toEqual({
          local: "A",
        });

        const whilePending = reducer(afterFirstList, pending("D"));
        const settled = reducer(
          whilePending,
          rejected("D", { message: "boom" })
        );

        expect(settled.list[repoId].isListingBranches).toBe(false);
        expect(settled.list[repoId].hasCompletedBranchList).toBe(true);
      });

      it("an abort before BEGIN releases the flag without opening the gate", () => {
        const whilePending = run([pending("D")]);
        const settled = reducer(
          whilePending,
          rejected("D", { name: "AbortError", message: "Aborted" })
        );

        expect(settled.list[repoId].isListingBranches).toBe(false);
        expect(settled.list[repoId].hasCompletedBranchList).toBeUndefined();
      });

      // selectPersistableState persists isListingBranches but strips both
      // command-id maps, so a flag stuck before a restart comes back with no
      // stream recorded against it.
      it("releases a flag restored from persisted state", () => {
        const restored = {
          ...initialState,
          list: {
            [repoId]: {
              local: {},
              remote: {},
              isListingBranches: true,
              hasCompletedBranchList: true,
            },
          },
        };

        const settled = reducer(restored, fulfilled("B"));
        expect(settled.list[repoId].isListingBranches).toBe(false);
      });
    });
  });

  // A stream's events travel on their own IPC channel, so they can land after
  // the thunk settled: a graceful cancel keeps streaming, and an invoke reply
  // can beat the stream's BEGIN.
  describe("events from a settled branchList command", () => {
    const event = <T extends LoreEventTag>(
      tag: T,
      data: LoreEventTagLoreEventMap[T]["data"]
    ) =>
      ({
        tag,
        tagName: "",
        userContext: 0,
        data,
      }) as LoreEventTagLoreEventMap[T];

    const begin = (commandId: string, location: LoreBranchLocation) =>
      loreBranchListBegin({
        commandId,
        metadata,
        event: event(LoreEventTag.BRANCH_LIST_BEGIN, { location }),
      });

    const end = (commandId: string, location: LoreBranchLocation) =>
      loreBranchListEnd({
        commandId,
        metadata,
        event: event(LoreEventTag.BRANCH_LIST_END, { location }),
      });

    const entry = (commandId: string, id: string) =>
      loreBranchListEntries({
        commandId,
        metadata,
        events: [
          event(LoreEventTag.BRANCH_LIST_ENTRY, {
            id,
            name: id,
            isCurrent: false,
            ...branchEntryDefaults,
          }),
        ],
      });

    const pending = (requestId: string) => ({
      type: loreBranchList.pending.type,
      meta: { arg: { repositoryId: repoId }, requestId },
    });

    const rejected = (
      requestId: string,
      error: { name?: string; message?: string }
    ) => ({
      type: loreBranchList.rejected.type,
      meta: { arg: { repositoryId: repoId }, requestId },
      error,
    });

    const run = (
      actions: { type: string }[],
      state: typeof initialState = initialState
    ) =>
      actions.reduce(
        (s, action) => reducer(s, action as Parameters<typeof reducer>[1]),
        state
      );

    it("a BEGIN landing after a graceful cancel does not re-set isListingBranches", () => {
      const state = run([
        pending("A"),
        begin("A", LoreBranchLocation.LOCAL),
        rejected("A", { name: "AbortError", message: "Aborted" }),
        begin("A", LoreBranchLocation.REMOTE),
      ]);

      expect(state.list[repoId].isListingBranches).toBe(false);
      expect(state.list[repoId].activeBranchListCommandIds?.remote).toBe(
        undefined
      );
    });

    it("a BEGIN landing after the invoke reply settled the thunk does not re-set isListingBranches", () => {
      const state = run([
        pending("A"),
        rejected("A", { message: "boom" }),
        begin("A", LoreBranchLocation.LOCAL),
      ]);

      expect(state.list[repoId].isListingBranches).toBe(false);
      expect(state.list[repoId].hasCompletedBranchList).toBe(true);
    });

    it("entries and END from a settled command leave the lists untouched", () => {
      const state = run([
        pending("A"),
        begin("A", LoreBranchLocation.LOCAL),
        entry("A", "kept"),
        rejected("A", { name: "AbortError", message: "Aborted" }),
        entry("A", "late"),
        end("A", LoreBranchLocation.LOCAL),
      ]);

      expect(state.list[repoId].local.late).toBeUndefined();
      expect(state.list[repoId].local.kept).toBeTruthy();
    });

    it("a settled command's END does not prune a pending stream's fold", () => {
      const state = run([
        pending("A"),
        pending("B"),
        entry("B", "one"),
        rejected("A", { name: "AbortError", message: "Aborted" }),
        begin("A", LoreBranchLocation.LOCAL),
        end("A", LoreBranchLocation.LOCAL),
      ]);

      expect(state.list[repoId].local.one).toBeTruthy();
    });

    describe("location-scoped requests", () => {
      const scopedPending = (requestId: string, location: string) => ({
        type: loreBranchList.pending.type,
        meta: { arg: { repositoryId: repoId, location }, requestId },
      });

      it("entries for the other location are dropped", () => {
        const remoteEntry = loreBranchListEntries({
          commandId: "A",
          metadata,
          events: [
            event(LoreEventTag.BRANCH_LIST_ENTRY, {
              id: "r1",
              name: "r1",
              isCurrent: false,
              ...branchEntryDefaults,
              location: LoreBranchLocation.REMOTE,
            }),
          ],
        });
        const before = run([
          scopedPending("A", "local"),
          begin("A", LoreBranchLocation.LOCAL),
        ]);

        const state = run(
          [
            begin("A", LoreBranchLocation.REMOTE),
            remoteEntry,
            end("A", LoreBranchLocation.REMOTE),
          ],
          before
        );

        expect(state.list[repoId].remote).toEqual({});
        expect(state.list[repoId].activeBranchListCommandIds?.remote).toBe(
          undefined
        );
        expect(state.list[repoId].branchListCommandIds?.remote).toBe(undefined);
        expect(state.list[repoId].lastFetchedBranchesIds?.remote).toEqual([]);
      });

      it("a remote request folds remote events and drops local ones", () => {
        const state = run([
          scopedPending("B", "remote"),
          begin("B", LoreBranchLocation.LOCAL),
          begin("B", LoreBranchLocation.REMOTE),
        ]);

        expect(state.list[repoId].activeBranchListCommandIds).toEqual({
          remote: "B",
        });
      });

      it("a local request still folds its own location", () => {
        const state = run([
          scopedPending("A", "local"),
          begin("A", LoreBranchLocation.LOCAL),
          entry("A", "one"),
          end("A", LoreBranchLocation.LOCAL),
        ]);

        expect(state.list[repoId].local.one).toBeTruthy();
      });

      it("a remote request that ran no stream still settles the list", () => {
        const state = run([
          scopedPending("R", "remote"),
          {
            type: loreBranchList.fulfilled.type,
            meta: {
              arg: { repositoryId: repoId, location: "remote" },
              requestId: "R",
            },
          },
        ]);

        expect(state.list[repoId].listStatus?.remote).toMatchObject({
          listing: false,
          completedOnce: true,
          error: null,
        });
        expect(state.list[repoId].listStatus?.local.listing).toBe(false);
        expect(state.list[repoId].pendingBranchListCommandIds).toEqual({});
      });
    });

    it("still folds a command that is pending", () => {
      const state = run([
        pending("A"),
        begin("A", LoreBranchLocation.LOCAL),
        entry("A", "one"),
        end("A", LoreBranchLocation.LOCAL),
        { ...rejected("A", {}), type: loreBranchList.fulfilled.type },
      ]);

      expect(state.list[repoId].local.one).toBeTruthy();
      expect(state.list[repoId].isListingBranches).toBe(false);
      expect(state.list[repoId].pendingBranchListCommandIds).toEqual({});
    });
  });

  it("loreBranchListEnd prunes branches not fetched this round", () => {
    const state = {
      ...initialState,
      list: {
        [repoId]: {
          local: {
            keep: {
              id: "keep",
              name: "keep",
              location: LoreBranchLocation.LOCAL,
              category: "feature",
              latest: "h",
              stack: [],
              creator: "u",
              created: 1,
              isCurrent: false,
            },
            drop: {
              id: "drop",
              name: "drop",
              location: LoreBranchLocation.LOCAL,
              category: "feature",
              latest: "h",
              stack: [],
              creator: "u",
              created: 1,
              isCurrent: false,
            },
          },
          remote: {},
          isListingBranches: false,
          lastFetchedBranchesIds: { local: ["keep"], remote: [] },
        },
      },
    };

    const next = reducer(
      state,
      loreBranchListEnd({
        commandId: "c-end",
        metadata,
        event: {
          tag: LoreEventTag.BRANCH_LIST_END,
          tagName: "branchListEnd",
          userContext: 0,
          data: { location: LoreBranchLocation.LOCAL },
        } as LoreEventTagLoreEventMap[LoreEventTag.BRANCH_LIST_END],
      })
    );

    expect(next.list[repoId].local.keep).toBeTruthy();
    expect(next.list[repoId].local.drop).toBeUndefined();
  });

  // branchListMiddleware refetches with force:true, which bypasses loreQueue's
  // in-flight dedup, so two branchList streams can overlap on one repository.
  // Correlated by repositoryId alone they corrupt each other's fold.
  describe("two overlapping branchList streams", () => {
    const begin = (commandId: string) =>
      loreBranchListBegin({
        commandId,
        metadata,
        event: {
          tag: LoreEventTag.BRANCH_LIST_BEGIN,
          tagName: "branchListBegin",
          userContext: 0,
          data: { location: LoreBranchLocation.LOCAL },
        } as LoreEventTagLoreEventMap[LoreEventTag.BRANCH_LIST_BEGIN],
      });

    const entry = (commandId: string, id: string) =>
      loreBranchListEntries({
        commandId,
        metadata,
        events: [
          {
            tag: LoreEventTag.BRANCH_LIST_ENTRY,
            tagName: "branchListEntry",
            userContext: 0,
            data: {
              id,
              name: id,
              location: LoreBranchLocation.LOCAL,
              category: "feature",
              latest: "h",
              stack: [],
              creator: "u",
              created: 1,
              isCurrent: false,
            },
          } as LoreEventTagLoreEventMap[LoreEventTag.BRANCH_LIST_ENTRY],
        ],
      });

    const end = (commandId: string) =>
      loreBranchListEnd({
        commandId,
        metadata,
        event: {
          tag: LoreEventTag.BRANCH_LIST_END,
          tagName: "branchListEnd",
          userContext: 0,
          data: { location: LoreBranchLocation.LOCAL },
        } as LoreEventTagLoreEventMap[LoreEventTag.BRANCH_LIST_END],
      });

    const fold = (actions: { type: string }[]) =>
      actions.reduce((state, action) => reducer(state, action), initialState);

    it("does not let the superseded stream's END delete what the new one has not re-sent", () => {
      // A finishes mid-flight after B restarted the fold and delivered one of
      // its two branches. Uncorrelated, A's END prunes to just that one.
      const state = fold([
        started("A"),
        begin("A"),
        entry("A", "one"),
        entry("A", "two"),
        started("B"),
        begin("B"),
        entry("B", "one"),
        end("A"),
      ]);

      expect(state.list[repoId].local.one).toBeTruthy();
      expect(state.list[repoId].local.two).toBeTruthy();
    });

    it("ignores entries from a stream that no longer owns the fold", () => {
      const state = fold([
        started("A"),
        begin("A"),
        started("B"),
        begin("B"),
        entry("A", "stale"),
      ]);

      expect(state.list[repoId].local.stale).toBeUndefined();
    });

    it("still prunes on the owning stream's own END", () => {
      const state = fold([
        started("A"),
        begin("A"),
        entry("A", "gone"),
        started("B"),
        begin("B"),
        entry("B", "kept"),
        end("B"),
      ]);

      expect(state.list[repoId].local.kept).toBeTruthy();
      expect(state.list[repoId].local.gone).toBeUndefined();
    });

    it("accepts entries when no BEGIN claimed the location", () => {
      const state = fold([entry("A", "only")]);

      expect(state.list[repoId].local.only).toBeTruthy();
    });

    const pendingFor = (requestId: string) => ({
      type: loreBranchList.pending.type,
      meta: { arg: { repositoryId: repoId, location: "local" }, requestId },
    });

    // Forced refreshes (sync, then Reload) both run; the older one's events
    // can land after the newer one began.
    it("an older stream's late BEGIN, entries and END do not replace the newer list", () => {
      const state = fold([
        pendingFor("A"),
        pendingFor("B"),
        started("A"),
        started("B"),
        begin("B"),
        entry("B", "fresh"),
        begin("A"),
        entry("A", "stale"),
        end("A"),
        end("B"),
      ]);

      expect(Object.keys(state.list[repoId].local)).toEqual(["fresh"]);
      expect(state.list[repoId].branchListCommandIds?.local).toBe("B");
    });

    it("a dispatch the queue never ran does not take ownership", () => {
      const state = fold([
        pendingFor("B"),
        started("B"),
        begin("B"),
        pendingFor("C"),
        { type: loreBranchList.fulfilled.type, meta: pendingFor("C").meta },
        entry("B", "kept"),
        end("B"),
      ]);

      expect(state.list[repoId].local.kept).toBeTruthy();
      expect(state.list[repoId].branchListCommandIds?.local).toBe("B");
    });
  });

  it("loreLoadRepository.fulfilled sets selectedBranchId from payload", () => {
    const loadRepoFulfilled = {
      type: loreLoadRepository.fulfilled.type,
      payload: { statusRevision: { branch: "feature/x" } },
    };

    test(initialState, loadRepoFulfilled, {
      ...initialState,
      selectedBranchId: "feature/x",
    });
  });

  // Only a status load dispatched AFTER the merge settled (a "release
  // candidate") may clear isMergingBranch — earlier loads carry stale status
  // and would unblock watcher reads racing the transitional tree. A genuinely
  // failed candidate must still release, or the stuck flag suppresses the
  // watchers and the buffered-batch flush indefinitely.
  describe("merge gate release candidates", () => {
    const mergeArg = {
      repositoryId: repoId,
      repositoryPath: "/repo",
      branch: "feature",
      message: "merge msg",
    };
    const loadPending = (requestId: string, arg: object = {}) => ({
      type: loreLoadRepository.pending.type,
      meta: { requestId, arg },
    });
    const loadFulfilled = (requestId: string) => ({
      type: loreLoadRepository.fulfilled.type,
      payload: { statusRevision: { branch: "b1" } },
      meta: { requestId, arg: {} },
    });
    const loadRejected = (requestId: string, payload?: unknown) => ({
      type: loreLoadRepository.rejected.type,
      meta: { requestId, arg: {} },
      ...(payload !== undefined ? { payload } : {}),
    });

    const run = (
      state: typeof initialState,
      actions: { type: string }[]
    ): typeof initialState =>
      actions.reduce(
        (s, a) => reducer(s, a as Parameters<typeof reducer>[1]),
        state
      );

    const startMerge = () =>
      run(initialState, [
        setMergingBranch({ isMerging: true, expectedConflictsCount: 3 }),
      ]);

    const settledMerge = () =>
      run(startMerge(), [
        loreBranchMerge.fulfilled(undefined, "req-merge", mergeArg),
      ]);

    it("a pre-merge in-flight load settling mid-merge does not release the gate", () => {
      // Its pending predates even setMergingBranch.
      let state = run(initialState, [loadPending("req-old")]);
      state = run(state, [
        setMergingBranch({ isMerging: true, expectedConflictsCount: 3 }),
        loreBranchMerge.fulfilled(undefined, "req-merge", mergeArg),
        loadFulfilled("req-old"),
      ]);
      expect(state.isMergingBranch).toBe(true);

      state = run(state, [loadRejected("req-old")]);
      expect(state.isMergingBranch).toBe(true);
    });

    it("a load dispatched during merge execution is not a candidate either", () => {
      const state = run(startMerge(), [
        loadPending("req-mid"),
        loreBranchMerge.fulfilled(undefined, "req-merge", mergeArg),
        loadFulfilled("req-mid"),
      ]);
      expect(state.isMergingBranch).toBe(true);
    });

    it("a post-settle load fulfilling releases the gate", () => {
      const state = run(settledMerge(), [
        loadPending("req-refresh"),
        loadFulfilled("req-refresh"),
      ]);
      expect(state.isMergingBranch).toBe(false);
      expect(state.expectedConflictsCount).toBeNull();
      expect(state.mergeReleaseCandidates).toBeNull();
    });

    it("a genuinely failed candidate releases the gate when it is the last one", () => {
      const state = run(settledMerge(), [
        loadPending("req-refresh"),
        loadRejected("req-refresh"),
      ]);
      expect(state.isMergingBranch).toBe(false);
    });

    it("a superseded candidate defers to its superseder", () => {
      let state = run(settledMerge(), [
        loadPending("req-refresh"),
        loadPending("req-winner"),
        loadRejected("req-refresh", "superseded"),
      ]);
      expect(state.isMergingBranch).toBe(true);

      state = run(state, [loadFulfilled("req-winner")]);
      expect(state.isMergingBranch).toBe(false);
    });

    it("a failed candidate defers while another candidate is still in flight", () => {
      let state = run(settledMerge(), [
        loadPending("req-a"),
        loadPending("req-b"),
        loadRejected("req-a"),
      ]);
      expect(state.isMergingBranch).toBe(true);

      state = run(state, [loadRejected("req-b")]);
      expect(state.isMergingBranch).toBe(false);
    });

    it("activate:false imports are never candidates", () => {
      const state = run(settledMerge(), [
        loadPending("req-import", { activate: false }),
        loadFulfilled("req-import"),
      ]);
      expect(state.isMergingBranch).toBe(true);
    });

    it("merge rejection clears the gate and the candidate window", () => {
      const state = run(startMerge(), [
        loreBranchMerge.rejected(new Error("boom"), "req-merge", mergeArg),
      ]);
      expect(state.isMergingBranch).toBe(false);
      expect(state.mergeReleaseCandidates).toBeNull();
    });

    it("does not touch the gate outside a merge", () => {
      const state = run(initialState, [
        loadPending("req-x"),
        loadRejected("req-x"),
      ]);
      expect(state.isMergingBranch).toBe(false);
      expect(state.mergeReleaseCandidates).toBeNull();
    });
  });

  it("loreBranchSwitch.pending optimistically selects the branch id when local branch name matches", () => {
    const branchSwitchedPending = {
      type: loreBranchSwitch.pending.type,
      meta: {
        requestId: "req-1",
        arg: { repositoryId: repoId, branch: "switch-branch" },
      },
    };

    const branchData = {
      location: LoreBranchLocation.LOCAL,
      category: "feature",
      latest: "bafae0f3c21d7ac9ed20e3191b1220cf4b57a567",
      stack: [
        {
          branch: "ctx-main",
          revision: "1b2a7e9a7fae5010e62c5e49364b64d3ad3e9d0e",
        },
      ],
      creator: "user-hash",
      created: 1728900000000,
    };

    const list = {
      [repoId]: {
        isListingBranches: false,
        remote: {},
        local: {
          ["branch-id"]: {
            id: "branch-id",
            name: "switch-branch",
            isCurrent: false,
            ...branchData,
          },
          ["branch-id-2"]: {
            id: "branch-id-2",
            name: "switch-branch-2",
            isCurrent: true,
            ...branchData,
          },
        },
      },
    };

    test(
      { ...initialState, selectedBranchId: "branch-id-2", list },
      branchSwitchedPending,
      {
        ...initialState,
        selectedBranchId: "branch-id",
        _previousSelectedBranchId: "branch-id-2",
        switchRequestId: "req-1",
        pendingSwitch: { repositoryId: repoId, branchId: "branch-id" },
        list,
        isSwitchingBranch: true,
      }
    );
  });

  describe("switch-target pin", () => {
    const list = {
      [repoId]: {
        isListingBranches: false,
        remote: {},
        local: {
          ["main-id"]: {
            id: "main-id",
            name: "main",
            isCurrent: true,
            ...branchEntryDefaults,
          },
          ["branch-a-id"]: {
            id: "branch-a-id",
            name: "branch-a",
            isCurrent: false,
            ...branchEntryDefaults,
          },
        },
      },
    };

    const pendingFor = (requestId: string, branch: string) => ({
      type: loreBranchSwitch.pending.type,
      meta: { requestId, arg: { repositoryId: repoId, branch } },
    });

    const readReporting = (repositoryId: string, branch: string) => ({
      type: loreLoadRepository.fulfilled.type,
      payload: { id: repositoryId, statusRevision: { branch } },
      meta: { requestId: "read-1", arg: {} },
    });

    const switchedToBranchA = (requestId = "req-1") => {
      const afterPending = reducer(
        { ...initialState, selectedBranchId: "main-id", list },
        pendingFor(requestId, "branch-a")
      );
      return reducer(afterPending, {
        type: loreBranchSwitch.fulfilled.type,
        meta: { requestId, arg: { repositoryId: repoId, branch: "branch-a" } },
      });
    };

    it("keeps the switched-to branch selected when the post-switch read raced the SDK's branch pointer", () => {
      const afterPending = reducer(
        { ...initialState, selectedBranchId: "main-id", list },
        pendingFor("req-1", "branch-a")
      );
      expect(afterPending.selectedBranchId).toBe("branch-a-id");
      expect(afterPending.pendingSwitch).toEqual({
        repositoryId: repoId,
        branchId: "branch-a-id",
      });

      const afterFulfilled = reducer(afterPending, {
        type: loreBranchSwitch.fulfilled.type,
        meta: {
          requestId: "req-1",
          arg: { repositoryId: repoId, branch: "branch-a" },
        },
      });
      expect(afterFulfilled.switchRequestId).toBeNull();

      const afterStaleRead = reducer(
        afterFulfilled,
        readReporting(repoId, "main-id")
      );
      expect(afterStaleRead.selectedBranchId).toBe("branch-a-id");
      expect(afterStaleRead.pendingSwitch).toBeNull();
    });

    it("leaves the pin unset when the target resolves to no known branch", () => {
      const afterPending = reducer(
        { ...initialState, selectedBranchId: "main-id", list },
        pendingFor("req-1", "brand-new-branch")
      );
      // Pinning the pre-switch id here would reject every correct read that
      // follows and strand the selector on main forever.
      expect(afterPending.pendingSwitch).toBeNull();
      expect(afterPending.selectedBranchId).toBe("main-id");

      const afterRead = reducer(
        afterPending,
        readReporting(repoId, "new-branch-id")
      );
      expect(afterRead.selectedBranchId).toBe("new-branch-id");
    });

    it("lets a second disagreeing read through so an out-of-band branch change is never suppressed for good", () => {
      const afterRacedRead = reducer(
        switchedToBranchA(),
        readReporting(repoId, "main-id")
      );
      expect(afterRacedRead.selectedBranchId).toBe("branch-a-id");

      // e.g. `lore branch switch main` from a terminal, seen via the watcher.
      const afterExternalSwitch = reducer(
        afterRacedRead,
        readReporting(repoId, "main-id")
      );
      expect(afterExternalSwitch.selectedBranchId).toBe("main-id");
    });

    it("does not treat another repository's read as raced against the pin", () => {
      const afterOtherRepoRead = reducer(
        switchedToBranchA(),
        readReporting("repo-2", "repo-2-main-id")
      );
      expect(afterOtherRepoRead.selectedBranchId).toBe("repo-2-main-id");
      // Nor spend it: the raced read this pin exists for has not arrived yet.
      expect(afterOtherRepoRead.pendingSwitch).toEqual({
        repositoryId: repoId,
        branchId: "branch-a-id",
      });

      // So the raced read it was armed for is still the one that gets dropped.
      const afterRacedRead = reducer(
        afterOtherRepoRead,
        readReporting(repoId, "main-id")
      );
      expect(afterRacedRead.selectedBranchId).toBe("repo-2-main-id");
      expect(afterRacedRead.pendingSwitch).toBeNull();
    });

    it("loreBranchCreate.fulfilled retires a pin left by the base-branch switch", () => {
      const afterCreate = reducer(switchedToBranchA(), {
        type: loreBranchCreate.fulfilled.type,
        payload: undefined,
        meta: { requestId: "req-2", arg: { repositoryId: repoId } },
      });
      expect(afterCreate.pendingSwitch).toBeNull();

      const afterRead = reducer(
        afterCreate,
        readReporting(repoId, "created-branch-id")
      );
      expect(afterRead.selectedBranchId).toBe("created-branch-id");
    });

    it("tolerates preloaded branch state that predates the pin field", () => {
      // Not rehydration — hydrateState deepmerges over initialState, so the
      // field is null there. This is state a test hands the store directly,
      // which several suites (e.g. revisionsCohortBatcher) do.
      const { pendingSwitch: _omitted, ...withoutPin } = initialState;

      const afterRead = reducer(
        withoutPin as typeof initialState,
        readReporting(repoId, "main-id")
      );
      expect(afterRead.selectedBranchId).toBe("main-id");
    });

    it("reverts an overlapping switch chain to the last settled branch, not the previous switch's optimistic pick", () => {
      const afterB = reducer(
        { ...initialState, selectedBranchId: "main-id", list },
        pendingFor("req-b", "branch-a")
      );
      const afterC = reducer(afterB, pendingFor("req-c", "main"));
      expect(afterC._previousSelectedBranchId).toBe("main-id");

      const afterCRejected = reducer(afterC, {
        type: loreBranchSwitch.rejected.type,
        meta: { requestId: "req-c", arg: { repositoryId: repoId } },
      });
      expect(afterCRejected.selectedBranchId).toBe("main-id");
    });
  });

  it("loreBranchSwitch.rejected restores selectedBranchId to _previousSelectedBranchId", () => {
    const rejected = {
      type: loreBranchSwitch.rejected.type,
      meta: { requestId: "req-1", arg: { repositoryId: repoId } },
    };

    test(
      {
        ...initialState,
        selectedBranchId: "new",
        _previousSelectedBranchId: "old",
        switchRequestId: "req-1",
        pendingSwitch: { repositoryId: repoId, branchId: "new" },
        isSwitchingBranch: true,
      },
      rejected,
      {
        ...initialState,
        selectedBranchId: "old",
        _previousSelectedBranchId: "old",
        switchRequestId: null,
        pendingSwitch: null,
        isSwitchingBranch: false,
      }
    );
  });

  it("ignores a superseded switch settling so it can't revert the switch still in flight", () => {
    const stateWithNewerSwitch = {
      ...initialState,
      selectedBranchId: "branch-c-id",
      _previousSelectedBranchId: "branch-b-id",
      switchRequestId: "req-c",
      pendingSwitch: { repositoryId: repoId, branchId: "branch-c-id" },
      isSwitchingBranch: true,
    };

    const rejectedB = {
      type: loreBranchSwitch.rejected.type,
      meta: { requestId: "req-b", arg: { repositoryId: repoId } },
    };

    test(stateWithNewerSwitch, rejectedB, stateWithNewerSwitch);
  });

  it("loreBranchSwitch.pending sets isSwitchingBranch to true", () => {
    const branchSwitchedPending = {
      type: loreBranchSwitch.pending.type,
      meta: { requestId: "req-1", arg: { repositoryId: repoId } },
    };

    test(initialState, branchSwitchedPending, {
      ...initialState,
      isSwitchingBranch: true,
      switchRequestId: "req-1",
      _previousSelectedBranchId: null,
    });
  });

  it("loreBranchSwitch.fulfilled clears isSwitchingBranch", () => {
    const branchSwitchedFulfilled = {
      type: loreBranchSwitch.fulfilled.type,
      meta: { requestId: "req-1", arg: { repositoryId: repoId } },
    };

    test(
      { ...initialState, isSwitchingBranch: true, switchRequestId: "req-1" },
      branchSwitchedFulfilled,
      {
        ...initialState,
        isSwitchingBranch: false,
        switchRequestId: null,
      }
    );
  });

  it("setSwitchingBranch sets isSwitchingBranch to provided value", () => {
    test(initialState, setSwitchingBranch(true), {
      ...initialState,
      isSwitchingBranch: true,
    });

    test(
      { ...initialState, isSwitchingBranch: true },
      setSwitchingBranch(false),
      {
        ...initialState,
        isSwitchingBranch: false,
      }
    );
  });

  it("loreBranchPush.pending sets isPushingBranch to true", () => {
    const pushPending = {
      type: loreBranchPush.pending.type,
      meta: { arg: { repositoryId: repoId } },
    };

    test(initialState, pushPending, {
      ...initialState,
      isPushingBranch: true,
    });
  });

  it("loreBranchPush.fulfilled sets isPushingBranch to false and optimistically adds local branch to remote", () => {
    const localBranch: LoreBranchListEntryEventData = {
      id: "branch-id",
      name: "feature/my-branch",
      location: LoreBranchLocation.LOCAL,
      category: "feature",
      latest: "abc123",
      stack: [],
      creator: "user-hash",
      created: 1728900000000,
      isCurrent: true,
    };

    const state = {
      ...initialState,
      selectedBranchId: "branch-id",
      isPushingBranch: true,
      list: {
        [repoId]: {
          local: { "branch-id": localBranch },
          remote: {},
          isListingBranches: false,
        },
      },
    };

    const pushFulfilled = {
      type: loreBranchPush.fulfilled.type,
      meta: { arg: { repositoryId: repoId } },
    };

    const next = reducer(state, pushFulfilled);

    expect(next.isPushingBranch).toBe(false);
    expect(next.list[repoId].remote["branch-id"]).toEqual({
      ...localBranch,
      location: LoreBranchLocation.REMOTE,
    });
    expect(next.list[repoId].local["branch-id"]).toEqual(localBranch);
  });

  it("loreBranchPush.rejected sets isPushingBranch to false", () => {
    const pushRejected = {
      type: loreBranchPush.rejected.type,
    };

    test({ ...initialState, isPushingBranch: true }, pushRejected, {
      ...initialState,
      isPushingBranch: false,
    });
  });

  describe("archivingBranches", () => {
    const archiveArg = {
      repositoryId: repoId,
      repositoryPath: "/repo",
      branch: "feature",
    };
    const listArg = { repositoryId: repoId, path: "/repo" };
    const archivePending = (requestId = "archive-1") =>
      loreBranchArchive.pending(requestId, archiveArg);
    const archiveFulfilled = (requestId = "archive-1") =>
      loreBranchArchive.fulfilled(undefined, requestId, archiveArg);
    const archiveRejected = (requestId = "archive-1") =>
      loreBranchArchive.rejected(new Error("boom"), requestId, archiveArg);
    const entryOf = (state: typeof initialState) =>
      state.archivingBranches?.[repoId]?.feature;

    it("marks the branch pending while the archive is in flight", () => {
      const next = reducer(initialState, archivePending());
      expect(entryOf(next)).toEqual({
        requestId: "archive-1",
        status: "pending",
      });
    });

    // Branch names are user-controlled; a prototype-backed map would report
    // "toString" or "constructor" as already archiving.
    it("keys branches in a null-prototype map", () => {
      const next = reducer(initialState, archivePending());
      expect(Object.getPrototypeOf(next.archivingBranches?.[repoId])).toBe(
        null
      );
      expect(next.archivingBranches?.[repoId]?.["toString"]).toBeUndefined();
    });

    it("clears the entry when the archive fails", () => {
      let state = reducer(initialState, archivePending());
      state = reducer(state, archiveRejected());
      expect(entryOf(state)).toBeUndefined();
    });

    it("ignores a settlement from a different archive request", () => {
      let state = reducer(initialState, archivePending("archive-2"));
      state = reducer(state, archiveRejected("archive-1"));
      state = reducer(state, archiveFulfilled("archive-1"));
      expect(entryOf(state)).toEqual({
        requestId: "archive-2",
        status: "pending",
      });
    });

    it("keeps the entry as archived until the next branch list settles", () => {
      let state = reducer(initialState, archivePending());
      state = reducer(state, archiveFulfilled());
      expect(entryOf(state)?.status).toBe("archived");

      state = reducer(state, loreBranchList.pending("list-1", listArg));
      expect(entryOf(state)?.refreshRequestId).toBe("list-1");

      state = reducer(
        state,
        loreBranchList.fulfilled(undefined, "list-1", listArg)
      );
      expect(entryOf(state)).toBeUndefined();
    });

    // A list already in flight when the archive succeeded may have listed the
    // branch before it was archived; only one started afterwards may release it.
    it("is not released by a branch list that started before the archive succeeded", () => {
      let state = reducer(initialState, archivePending());
      state = reducer(state, loreBranchList.pending("list-early", listArg));
      state = reducer(state, archiveFulfilled());
      state = reducer(
        state,
        loreBranchList.fulfilled(undefined, "list-early", listArg)
      );
      expect(entryOf(state)?.status).toBe("archived");
    });

    // The slice still lists the archived branch, so releasing here would bring
    // back an actionable row; the next list claims the entry instead.
    describe("while the archived branch is still listed", () => {
      const listedBranch: LoreBranchListEntryEventData = {
        ...branchEntryDefaults,
        id: "feature-id",
        name: "feature",
        isCurrent: false,
      };
      const archivedAndClaimed = () => {
        let state = reducer(
          {
            ...initialState,
            list: {
              [repoId]: {
                local: { "feature-id": listedBranch },
                remote: {},
                isListingBranches: false,
              },
            },
          },
          archivePending()
        );
        state = reducer(state, archiveFulfilled());
        return reducer(state, loreBranchList.pending("list-1", listArg));
      };

      it("keeps the entry hidden and unclaimed when the list is rejected", () => {
        let state = reducer(
          archivedAndClaimed(),
          loreBranchList.rejected(new Error("boom"), "list-1", listArg)
        );
        expect(entryOf(state)).toEqual({
          requestId: "archive-1",
          status: "archived",
        });

        state = reducer(state, loreBranchList.pending("list-2", listArg));
        expect(entryOf(state)?.refreshRequestId).toBe("list-2");
      });

      it("keeps the entry when the list settles without streaming (cache hit or joiner)", () => {
        const state = reducer(
          archivedAndClaimed(),
          loreBranchList.fulfilled(undefined, "list-1", listArg)
        );
        expect(entryOf(state)).toEqual({
          requestId: "archive-1",
          status: "archived",
        });
      });

      it("releases the entry when the list streamed and still reports the branch", () => {
        let state = archivedAndClaimed();
        state = {
          ...state,
          list: {
            [repoId]: {
              ...state.list[repoId],
              branchListCommandIds: { local: "list-1" },
            },
          },
        };
        state = reducer(
          state,
          loreBranchList.fulfilled(undefined, "list-1", listArg)
        );
        expect(entryOf(state)).toBeUndefined();
      });
    });

    it("leaves a pending archive unclaimed by a branch list", () => {
      let state = reducer(initialState, archivePending());
      state = reducer(state, loreBranchList.pending("list-1", listArg));
      state = reducer(
        state,
        loreBranchList.fulfilled(undefined, "list-1", listArg)
      );
      expect(entryOf(state)).toEqual({
        requestId: "archive-1",
        status: "pending",
      });
    });
  });
});
