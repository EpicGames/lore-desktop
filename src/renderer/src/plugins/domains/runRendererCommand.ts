// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Renderer-side command executor. Looks up commands across rendererDomains
// and runs them with AbortController support. Authorization happens at the
// caller: main-side at dispatch entry for main-tier plugins (bridge tier 4,
// before streaming), and in rendererBridge.startRun for renderer-tier
// plugins — no grant gate here.

import { rendererDomains } from "./index";

import type {
  RendererCommandHost,
  RendererCommandImpl,
} from "./defineRendererDomain";
import type { AppStore } from "../../state/store";
import type { StreamCallbacks } from "@lore-vcs/desktop-plugins-sdk";

export function findRendererCommand(
  key: string
): RendererCommandImpl | undefined {
  for (const domain of rendererDomains) {
    const cmds = domain.commands;
    if (!cmds) continue;
    for (const k of Object.keys(cmds)) {
      if (k.startsWith("$")) continue;
      if (k !== key) continue;
      const raw = (cmds as Record<string, unknown>)[k];
      if (typeof raw === "function") {
        return raw as RendererCommandImpl;
      }
    }
  }
  return undefined;
}

interface RunDeps {
  store: AppStore;
  pluginId: string;
}

type Callbacks = StreamCallbacks<unknown>;

export function runRendererCommand(
  deps: RunDeps,
  key: string,
  args: unknown,
  cbs: Callbacks
): { cancel(): void } {
  const resolved = findRendererCommand(key);
  if (!resolved) {
    cbs.error?.(new Error(`[plugins] renderer command not found: "${key}"`));
    return { cancel: () => {} };
  }

  const ac = new AbortController();
  let cancelled = false;

  const host: RendererCommandHost = {
    dispatch: deps.store.dispatch,
    getState: deps.store.getState,
  };

  // Guard: after cancel(), suppress all further callbacks.
  const safeCbs: Required<Callbacks> = {
    next(v) {
      if (!cancelled) cbs.next?.(v);
    },
    error(e) {
      if (!cancelled) cbs.error?.(e);
    },
    complete() {
      if (!cancelled) cbs.complete?.();
    },
  };

  void (async () => {
    try {
      const result = resolved(host, args, {
        signal: ac.signal,
        caller: deps.pluginId,
      });
      // Check for AsyncIterable
      if (
        result != null &&
        typeof result === "object" &&
        Symbol.asyncIterator in (result as Record<symbol, unknown>)
      ) {
        const iter = result as AsyncIterable<unknown>;
        for await (const item of iter) {
          if (cancelled) return;
          safeCbs.next(item);
        }
        safeCbs.complete();
      } else {
        const value = await result;
        safeCbs.next(value);
        safeCbs.complete();
      }
    } catch (err) {
      safeCbs.error(err instanceof Error ? err : new Error(String(err)));
    }
  })();

  return {
    cancel() {
      if (cancelled) return;
      cancelled = true;
      ac.abort();
    },
  };
}
