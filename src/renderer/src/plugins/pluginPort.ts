// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Renderer-process concrete implementation of the SDK's PluginPort,
// wrapping the MessagePort transferred from main. Symmetric with
// createMainPluginPort: postMessage routes outbound, onMessage fans in via
// addEventListener (not .onmessage, so multiple subscribers compose), and
// dispose closes the port and stops delivery. start() is called eagerly to
// flush any messages queued during transfer; calling it twice is a no-op.

import type { PluginPort } from "@lore-vcs/desktop-plugins-sdk";

export function createRendererPluginPort(port: MessagePort): PluginPort {
  let disposed = false;
  let handlers: Array<(payload: unknown) => void> = [];

  const onPortMessage = (ev: MessageEvent) => {
    if (disposed) return;
    const snapshot = handlers.slice();
    for (const h of snapshot) {
      try {
        h(ev.data);
      } catch (err) {
        console.error("[plugins/transport] onMessage handler threw", err);
      }
    }
  };

  port.addEventListener("message", onPortMessage);
  port.start();

  return {
    postMessage(payload) {
      if (disposed) return;
      port.postMessage(payload);
    },
    onMessage(handler) {
      if (disposed) {
        return { dispose: () => {} };
      }
      handlers.push(handler);
      return {
        dispose() {
          const idx = handlers.indexOf(handler);
          if (idx >= 0) handlers.splice(idx, 1);
        },
      };
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      handlers = [];
      port.removeEventListener("message", onPortMessage);
      try {
        port.close();
      } catch {
        // intentionally empty
      }
    },
  };
}
