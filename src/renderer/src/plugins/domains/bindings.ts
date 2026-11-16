// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Renderer event bindings — bridge Redux actions to domain event payloads.
// The host middleware iterates bindings after each action and emits matching
// host events. Stateful bindings (repository lifecycle) thread context
// across invocations via EventBindingContext.

import { filesTreeLoadFile } from "@renderer/state/actions/filesTreeLoadFile";
import { loreLoadRepository } from "@renderer/state/actions/loreLoadRepository";
import { filesTreeFileOpenedFromCache } from "@renderer/state/slices/filesTreeSlice";

import type { UnknownAction } from "@reduxjs/toolkit";

export interface EventBindingContext {
  lastRepoPath: string | undefined;
}

// $type is a phantom so the SDK's InferEvents recovers the payload type.
export interface RendererEventBinding<P> {
  readonly $kind: "binding";
  readonly $type: P;
  handle(
    action: UnknownAction,
    ctx: EventBindingContext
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
