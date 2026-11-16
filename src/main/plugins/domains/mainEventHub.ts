// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Host code emits main-domain events here (e.g. fs.changed from the fs
// watcher); MainPluginRuntime bridges hub → hostEventForwarder.
// Emit sites (fs watcher) and the runtime bridge (MainPluginRuntime →
// hostEventForwarder) share this instance.

export interface MainEventHub {
  emit(key: string, payload: unknown): void;
  on(listener: (key: string, payload: unknown) => void): { dispose(): void };
}

function createMainEventHub(): MainEventHub {
  const listeners: Array<(key: string, payload: unknown) => void> = [];

  return {
    emit(key: string, value: unknown): void {
      // Snapshot: a listener may dispose during dispatch.
      const snapshot = listeners.slice();
      for (const fn of snapshot) {
        fn(key, value);
      }
    },

    on(listener: (key: string, payload: unknown) => void): { dispose(): void } {
      listeners.push(listener);
      return {
        dispose(): void {
          const idx = listeners.indexOf(listener);
          if (idx !== -1) listeners.splice(idx, 1);
        },
      };
    },
  };
}

export const mainEventHub = createMainEventHub();
