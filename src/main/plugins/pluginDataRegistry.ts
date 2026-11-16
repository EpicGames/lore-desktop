// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Main-process binding of the shared data-key store. All key-entry,
// subscriber, end-handler, and flush logic lives in createDataKeyStore
// (src/shared/plugins/createDataKeyStore.ts). The sole per-process
// difference is the dev predicate injected here.

import { createDataKeyStore } from "../../shared/plugins/createDataKeyStore";

import type { DataKeyStore } from "../../shared/plugins/createDataKeyStore";

export type PluginDataRegistry = DataKeyStore;

export function createPluginDataRegistry(): PluginDataRegistry {
  return createDataKeyStore({
    // Allowlist, not `!== "production"`: NODE_ENV is commonly unset in a
    // packaged Electron main process, so the negative form would throw in
    // shipped builds. We enumerate the environments where throwing is
    // appropriate.
    isDev: () =>
      process.env.NODE_ENV === "development" || process.env.NODE_ENV === "test",
  });
}
