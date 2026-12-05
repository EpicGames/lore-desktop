// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Renderer event bindings — bridge Redux actions to domain event payloads.
// The host middleware iterates bindings after each action and emits matching
// host events. Stateful bindings (repository lifecycle) thread context
// across invocations via EventBindingContext.

import { LoreBranchLocation } from "@lore-vcs/sdk/types/enums";
import { filesTreeLoadFile } from "@renderer/state/actions/filesTreeLoadFile";
import {
  loreBranchList,
  loreBranchListStarted,
} from "@renderer/state/actions/loreBranchList";
import { loreLoadRepository } from "@renderer/state/actions/loreLoadRepository";
import { loreBranchListEnd } from "@renderer/state/slices/branchesSlice";
import { filesTreeFileOpenedFromCache } from "@renderer/state/slices/filesTreeSlice";

import type { UnknownAction } from "@reduxjs/toolkit";
import type { RootState } from "@renderer/state/store";
import type { BranchListLocation } from "@renderer/utils/branchListScope";

export interface EventBindingContext {
  lastRepoPath: string | undefined;
  // commandId -> locations its stream ended, moved to pendingBranchesUpdated on its settle.
  endedBranchLists?: Record<string, BranchListLocation[]>;
  // `${repositoryId}:${location}` -> commandId of the latest started listing.
  branchListOwners?: Record<string, string>;
  // Settled locations held until repository.branches is readable.
  pendingBranchesUpdated?: {
    repositoryId: string;
    locations: BranchListLocation[];
  };
}

// $type is a phantom so the SDK's InferEvents recovers the payload type.
export interface RendererEventBinding<P> {
  readonly $kind: "binding";
  readonly $type: P;
  handle(
    action: UnknownAction,
    ctx: EventBindingContext,
    getState: () => RootState
  ): { payloads: P[]; nextContext?: Partial<EventBindingContext> };
}

// Extracts the narrowed action type from a type-guard-bearing action creator.
type MatchedAction<C> = C extends {
  match(action: unknown): action is infer A;
}
  ? A
  : never;

// Simple binding: one action creator → one payload, no context mutation.
export function from<
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- action creator type varies; we only need .match
  C extends { match(action: unknown): action is any },
  P,
>(creator: C, map: (action: MatchedAction<C>) => P): RendererEventBinding<P> {
  return {
    $kind: "binding",
    $type: undefined as unknown as P,
    handle(action) {
      if (creator.match(action)) {
        return { payloads: [map(action as MatchedAction<C>)] };
      }
      return { payloads: [] };
    },
  };
}

function basename(p: string): string {
  if (!p) return p;
  const i = Math.max(p.lastIndexOf("/"), p.lastIndexOf("\\"));
  return i >= 0 ? p.slice(i + 1) : p;
}

// loreLoadRepository's thunk type is too complex for TS to infer through
// .match() narrowing — cast after the guard.
type LoadRepoAction = { meta: { arg: { path?: string } } };

// file.opened has two triggers: a real load, and a selection served from the
// files-tree cache. A cache hit must be indistinguishable from a load to
// plugins, so both feed one binding rather than one emit site each.
export const fileOpenedBinding: RendererEventBinding<{
  path: string;
  name: string;
}> = {
  $kind: "binding",
  $type: undefined as unknown as { path: string; name: string },
  handle(action) {
    const path = filesTreeLoadFile.fulfilled.match(action as never)
      ? (action as unknown as { meta: { arg: { path?: string } } }).meta.arg
          .path
      : filesTreeFileOpenedFromCache.match(action as never)
        ? (action as unknown as { payload: { path: string } }).payload.path
        : undefined;
    if (typeof path !== "string" || path.length === 0) {
      return { payloads: [] };
    }
    return { payloads: [{ path, name: basename(path) }] };
  },
};

// Stateful lifecycle bindings. Each binding emits only its own key's
// payloads; all three agree on nextContext so last-write-wins merge in
// the middleware is safe.

export const repositoryOpenedBinding: RendererEventBinding<{
  path: string;
  name: string;
}> = {
  $kind: "binding",
  $type: undefined as unknown as { path: string; name: string },
  handle(action, ctx) {
    if (!loreLoadRepository.fulfilled.match(action as never)) {
      return { payloads: [] };
    }
    const newPath = (action as unknown as LoadRepoAction).meta.arg.path;
    if (typeof newPath !== "string" || newPath.length === 0) {
      return { payloads: [] };
    }

    // First load or switching repos — emit opened
    if (ctx.lastRepoPath === undefined || ctx.lastRepoPath !== newPath) {
      return {
        payloads: [{ path: newPath, name: basename(newPath) }],
        nextContext: { lastRepoPath: newPath },
      };
    }
    return { payloads: [] };
  },
};

export const repositoryChangedBinding: RendererEventBinding<{
  path: string;
}> = {
  $kind: "binding",
  $type: undefined as unknown as { path: string },
  handle(action, ctx) {
    if (!loreLoadRepository.fulfilled.match(action as never)) {
      return { payloads: [] };
    }
    const newPath = (action as unknown as LoadRepoAction).meta.arg.path;
    if (typeof newPath !== "string" || newPath.length === 0) {
      return { payloads: [] };
    }

    // Same repo reloaded
    if (ctx.lastRepoPath !== undefined && ctx.lastRepoPath === newPath) {
      return { payloads: [{ path: newPath }] };
    }
    return { payloads: [] };
  },
};

export const repositoryClosedBinding: RendererEventBinding<{
  path: string;
}> = {
  $kind: "binding",
  $type: undefined as unknown as { path: string },
  handle(action, ctx) {
    if (!loreLoadRepository.fulfilled.match(action as never)) {
      return { payloads: [] };
    }
    const newPath = (action as unknown as LoadRepoAction).meta.arg.path;
    if (typeof newPath !== "string" || newPath.length === 0) {
      return { payloads: [] };
    }

    // Switching repos — emit closed for the old one
    if (ctx.lastRepoPath !== undefined && ctx.lastRepoPath !== newPath) {
      return {
        payloads: [{ path: ctx.lastRepoPath }],
        nextContext: { lastRepoPath: newPath },
      };
    }
    return { payloads: [] };
  },
};

// Keyed `${repositoryId}:${location}` (repository ids are user-influenced).
function ownerKey(repositoryId: string, location: BranchListLocation): string {
  return `${repositoryId}:${location}`;
}

function toLocation(
  location: LoreBranchLocation | undefined
): BranchListLocation {
  return location === LoreBranchLocation.LOCAL ? "local" : "remote";
}

const BOTH_LOCATIONS: readonly BranchListLocation[] = ["local", "remote"];

function withLocations(
  current: readonly BranchListLocation[] | undefined,
  added: readonly BranchListLocation[]
): BranchListLocation[] {
  return BOTH_LOCATIONS.filter(
    (loc) => current?.includes(loc) || added.includes(loc)
  );
}

interface BranchesReadability {
  activeRepositoryId(state: RootState): string | undefined;
  isBranchesReadable(state: RootState): boolean;
}

// One event per location whose owned stream ended, emitted once that listing has
// settled and repository.branches is readable, so a handler can read the list.
export function createBranchesUpdatedBinding(
  readability: BranchesReadability
): RendererEventBinding<{ location: BranchListLocation }> {
  return {
    $kind: "binding",
    $type: undefined as unknown as { location: BranchListLocation },
    handle(action, ctx, getState) {
      // Same start-order ownership as branchesSlice: forced refreshes overlap,
      // and a superseded stream's END must not count.
      if (loreBranchListStarted.match(action)) {
        const { repositoryId, location, commandId } = action.payload;
        const owners: Record<string, string> = Object.assign(
          Object.create(null),
          ctx.branchListOwners
        );
        for (const loc of location ? [location] : BOTH_LOCATIONS) {
          owners[ownerKey(repositoryId, loc)] = commandId;
        }
        return { payloads: [], nextContext: { branchListOwners: owners } };
      }

      let ended = ctx.endedBranchLists;
      let pending = ctx.pendingBranchesUpdated;

      if (loreBranchListEnd.match(action)) {
        const { commandId, metadata, event } = action.payload;
        if (!event) return { payloads: [] };
        const loc = toLocation(event.data.location);
        const owner =
          ctx.branchListOwners?.[ownerKey(metadata.repositoryId, loc)];
        if (owner && owner !== commandId) return { payloads: [] };
        const next: Record<string, BranchListLocation[]> = Object.assign(
          Object.create(null),
          ended
        );
        next[commandId] = withLocations(next[commandId], [loc]);
        ended = next;
      } else if (
        loreBranchList.fulfilled.match(action as never) ||
        loreBranchList.rejected.match(action as never)
      ) {
        const { requestId, arg } = (
          action as unknown as {
            meta: { requestId: string; arg: { repositoryId: string } };
          }
        ).meta;
        const settled = ended?.[requestId];
        if (settled) {
          // Plugins only read the loaded repository, so only its settles queue events.
          const isActive =
            readability.activeRepositoryId(getState()) === arg.repositoryId;
          const rest: Record<string, BranchListLocation[]> = Object.assign(
            Object.create(null),
            ended
          );
          delete rest[requestId];
          ended = rest;
          if (isActive) {
            const kept =
              pending?.repositoryId === arg.repositoryId
                ? pending.locations
                : undefined;
            pending = {
              repositoryId: arg.repositoryId,
              locations: withLocations(kept, settled),
            };
          }
        }
        // A rejection with no END (a failed remote) records nothing, but can
        // still be what makes the list readable, so it falls through to the flush.
      } else if (!pending) {
        return { payloads: [] };
      }

      let payloads: { location: BranchListLocation }[] = [];
      if (pending) {
        const state = getState();
        // Belongs to a repository plugins no longer see.
        if (readability.activeRepositoryId(state) !== pending.repositoryId) {
          pending = undefined;
        } else if (readability.isBranchesReadable(state)) {
          payloads = pending.locations.map((location) => ({ location }));
          pending = undefined;
        }
      }

      const nextContext: Partial<EventBindingContext> = {};
      if (ended !== ctx.endedBranchLists) nextContext.endedBranchLists = ended;
      if (pending !== ctx.pendingBranchesUpdated) {
        nextContext.pendingBranchesUpdated = pending;
      }
      return Object.keys(nextContext).length > 0
        ? { payloads, nextContext }
        : { payloads };
    },
  };
}
