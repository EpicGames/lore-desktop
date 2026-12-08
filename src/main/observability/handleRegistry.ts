// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type { Lane } from "./types";

export interface Handle {
  handleId: number;
  kind: "store" | "tree";
  // Empty for a remote-only in-memory store, which claims no path.
  repositoryRoot: string;
  command: string;
  lane: Lane;
  openedAt: number;
}

// Bounds memory if handles are opened and never closed.
const MAX_HANDLES = 10_000;

export function createHandleRegistry() {
  const handles: Record<string, Handle> = Object.create(null);
  let size = 0;
  let dropped = 0;

  return {
    add(h: Handle): void {
      const key = String(h.handleId);
      if (!handles[key]) {
        if (size >= MAX_HANDLES) {
          dropped++;
          return;
        }
        size++;
      }
      handles[key] = { ...h };
    },
    remove(handleId: number): void {
      const key = String(handleId);
      if (!handles[key]) return;
      delete handles[key];
      size--;
    },
    clearRepository(repositoryRoot: string): void {
      for (const key of Object.keys(handles)) {
        if (handles[key].repositoryRoot === repositoryRoot) {
          delete handles[key];
          size--;
        }
      }
    },
    droppedCount(): number {
      return dropped;
    },
    list(repositoryRoot: string): readonly Handle[] {
      if (!repositoryRoot) return [];
      return Object.values(handles).filter(
        (h) => h.repositoryRoot === repositoryRoot
      );
    },
  };
}

export type HandleRegistry = ReturnType<typeof createHandleRegistry>;
