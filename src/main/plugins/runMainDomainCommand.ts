// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Shared executor for main-domain command impls. Handles Promise and
// AsyncIterable return types, delivering results via callbacks.

import { mainDomains } from "./domains";

import type { MainCommandHost } from "./domains/defineMainDomain";
import type { StreamCallbacks } from "@lore-vcs/desktop-plugins-sdk";

export type MainCommandImpl = (
  main: MainCommandHost,
  args: unknown,
  ctx: { signal: AbortSignal }
) => unknown;

// Scan mainDomains for a command impl by key (skip $-prefixed metadata).
export function findMainDomainCommand(key: string): MainCommandImpl | null {
  for (const domain of mainDomains) {
    const cmds = domain.commands;
    if (!cmds) continue;
    for (const k of Object.keys(cmds)) {
      if (k.startsWith("$")) continue;
      if (k !== key) continue;
      const entry = (cmds as Record<string, unknown>)[k];
      if (typeof entry === "function") {
        return entry as MainCommandImpl;
      }
    }
  }
  return null;
}

export function runMainDomainCommand(
  impl: MainCommandImpl,
  host: MainCommandHost,
  args: unknown,
  cbs: StreamCallbacks<unknown>
): { cancel(): void } {
  const ac = new AbortController();
  let finished = false;

  function guard(): boolean {
    return finished || ac.signal.aborted;
  }

  void (async () => {
    try {
      const result = impl(host, args, { signal: ac.signal });
      if (
        result != null &&
        typeof result === "object" &&
        Symbol.asyncIterator in (result as object)
      ) {
        const iter = result as AsyncIterable<unknown>;
        for await (const item of iter) {
          if (guard()) return;
          cbs.next?.(item);
        }
        if (guard()) return;
        cbs.complete?.();
      } else {
        const resolved = await result;
        if (guard()) return;
        cbs.next?.(resolved);
        cbs.complete?.();
      }
    } catch (e) {
      if (guard()) return;
      cbs.error?.(e instanceof Error ? e : new Error(String(e)));
    } finally {
      finished = true;
    }
  })();

  return {
    cancel() {
      ac.abort();
    },
  };
}
