// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { EventEmitter } from "events";

// `onPage:<pluginId>/<pageId>` fires when the renderer enters a plugin-page
// route (via rendererBridgeServer's IPC into this bus); the matching plugin
// lazy-activates on route entry.
export type ActivationEventName = `onPage:${string}`;

export interface ActivationEventBus {
  emit(event: ActivationEventName): void;
  on(event: ActivationEventName, handler: () => void): () => void;
  waitFor(event: ActivationEventName): Promise<void>;
  dispose(): void;
}

export function createActivationEventBus(): ActivationEventBus {
  const emitter = new EventEmitter();
  // Headroom so Node's default warning doesn't fire on legitimate
  // multi-plugin subscribe passes.
  emitter.setMaxListeners(200);

  return {
    emit(event) {
      emitter.emit(event);
    },
    on(event, handler) {
      emitter.on(event, handler);
      return () => {
        emitter.off(event, handler);
      };
    },
    waitFor(event) {
      return new Promise((resolve) => {
        emitter.once(event, () => resolve());
      });
    },
    dispose() {
      emitter.removeAllListeners();
    },
  };
}
