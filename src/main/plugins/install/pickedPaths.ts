// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Paths the native file picker returned to the renderer this session. The
// renderer realm is shared with plugin bundles, so the only install source
// main trusts is one it handed out itself; membership is the exact string
// returned, so the check needs no filesystem access.
export interface PickedPaths {
  record(filePath: string): void;
  has(filePath: string): boolean;
  consume(filePath: string): void;
}

// Bounded so repeated picking cannot grow the set forever; 32 is far more
// than one session needs.
export const PICKED_PATHS_LIMIT = 32;

export function createPickedPaths(limit = PICKED_PATHS_LIMIT): PickedPaths {
  // Null-prototype: keys are user-chosen filesystem paths.
  const members: Record<string, true> = Object.create(null);
  const order: string[] = [];

  return {
    record(filePath) {
      // Re-picking an already-known path counts as fresh for eviction.
      if (members[filePath]) order.splice(order.indexOf(filePath), 1);
      members[filePath] = true;
      order.push(filePath);
      while (order.length > limit) {
        const oldest = order.shift();
        if (oldest !== undefined) delete members[oldest];
      }
    },
    has(filePath) {
      return !!members[filePath];
    },
    consume(filePath) {
      if (!members[filePath]) return;
      delete members[filePath];
      const at = order.indexOf(filePath);
      if (at >= 0) order.splice(at, 1);
    },
  };
}

// Session-wide instance shared by the picker handler and the installer.
export const pickedPaths = createPickedPaths();
