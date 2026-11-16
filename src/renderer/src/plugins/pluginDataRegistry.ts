// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Renderer-process binding of the shared data-key store. All key-entry,
// subscriber, end-handler, and flush logic lives in createDataKeyStore
// (src/shared/plugins/createDataKeyStore.ts). The sole per-process
// difference is the dev predicate injected here.
//
// By binding the shared store, this registry GAINED the end-signal
// machinery (endHandlers, parkedEndHandlers, DataSubscription.onEnd) it
// previously lacked.

import { createDataKeyStore } from "../../../shared/plugins/createDataKeyStore";

import type { DataKeyStore } from "../../../shared/plugins/createDataKeyStore";

export type PluginDataRegistry = DataKeyStore;

export function createPluginDataRegistry(): PluginDataRegistry {
  // `import.meta.env.DEV` is a Vite compile-time constant, statically
  // replaced to `false` in production builds.
  return createDataKeyStore({
    isDev: () => import.meta.env.DEV,
  });
}
