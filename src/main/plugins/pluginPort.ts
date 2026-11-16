// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Main-process implementation of the SDK's PluginPort, wrapping Electron's
// MessagePortMain. The other end of the channel is transferred to the
// renderer, where createRendererPluginPort wraps the web-standard MessagePort.
//
// MessagePortMain is shaped like a Node EventEmitter (on/off("message"))
// rather than a web MessagePort (.onmessage); both are duck-typed here.
// Disposal is idempotent.

import type { PluginPort } from "@lore-vcs/desktop-plugins-sdk";

interface ElectronLikeMessageEvent {
  data: unknown;
}

interface ElectronLikeMessagePort {
  postMessage(payload: unknown): void;
  on(event: "message", handler: (ev: ElectronLikeMessageEvent) => void): void;
  off?(event: "message", handler: (ev: ElectronLikeMessageEvent) => void): void;
  removeListener?(
    event: "message",
    handler: (ev: ElectronLikeMessageEvent) => void
  ): void;
  start(): void;
  close(): void;
}

export function createMainPluginPort(
  port: ElectronLikeMessagePort
): PluginPort {
  let disposed = false;
  let handlers: Array<(payload: unknown) => void> = [];

  const onPortMessage = (ev: ElectronLikeMessageEvent) => {
    if (disposed) return;
    const snapshot = handlers.slice();
    for (const h of snapshot) {
      try {
        h(ev.data);
      } catch (err) {
        // One bad handler must not break delivery for the rest.
        console.error("[plugins/transport] onMessage handler threw", err);
      }
    }
  };

  port.on("message", onPortMessage);
  // Electron requires start() before MessagePortMain delivers queued messages.
  try {
    port.start();
  } catch {
    // Some test stand-ins may not implement start; that's fine here.
  }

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
      const off = port.off ?? port.removeListener;
      if (off) {
        try {
          off.call(port, "message", onPortMessage);
        } catch {
          // ignore
        }
      }
      try {
        port.close();
      } catch {
        // ignore
      }
    },
  };
}
