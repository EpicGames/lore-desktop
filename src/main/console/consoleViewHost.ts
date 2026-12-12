// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type { ipcEvent } from "@shared/ipcEvents";

export type ConsoleTarget = {
  id: number;
  isDestroyed(): boolean;
  send(channel: string, ...args: unknown[]): void;
};

export type ConsoleViewHost = {
  ensure(): void;
  markReady(onReady?: () => void): void;
  markNotReady(): void;
  reset(): void;
  send(channel: ipcEvent | string, ...args: unknown[]): void;
  target: ConsoleTarget;
};

export function createConsoleViewHost(
  createTarget: () => ConsoleTarget
): ConsoleViewHost {
  let view: ConsoleTarget | undefined;
  let ready = false;

  function send(channel: string, ...args: unknown[]) {
    if (!view || !ready || view.isDestroyed()) return;
    view.send(channel, ...args);
  }

  return {
    ensure() {
      if (view) return;
      view = createTarget();
    },
    reset() {
      view = undefined;
      ready = false;
    },
    markNotReady() {
      ready = false;
    },
    markReady(onReady?: () => void) {
      if (!view || ready) return;
      ready = true;
      onReady?.();
    },
    send,
    target: {
      get id() {
        return view?.id ?? -1;
      },
      isDestroyed: () => view?.isDestroyed() ?? false,
      send,
    },
  };
}

export function ensureConsoleViewIfExpanded(
  host: Pick<ConsoleViewHost, "ensure">,
  expanded: boolean
) {
  if (expanded) host.ensure();
}
