// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// SDK-internal seed for the scoped plugin bridge. Not in the package's
// public exports — reached only by SDK hooks and the host's PluginRenderer
// via a deep import, never by plugin authors through `@lore-vcs/desktop-plugins-sdk`.
import { createContext, useContext } from "react";

import type { PluginBridge } from "../bridge";

// Lightweight context carrying only the plugin id. Provided alongside the
// bridge context so hooks that need the id but can tolerate an absent bridge
// (e.g. usePluginData in a slot contribution before activation) have a
// non-throwing path to it.
export const PluginIdContext = createContext<string | null>(null);

export const PluginBridgeContext = createContext<PluginBridge | null>(null);

export function useBridge(): PluginBridge {
  const bridge = useContext(PluginBridgeContext);
  if (!bridge) {
    throw new Error(
      "@lore-vcs/desktop-plugins-sdk/react: no PluginBridge in context. Hooks must be called inside a plugin surface subtree."
    );
  }
  return bridge;
}

// Synchronous data-plane surface consumed by usePluginData. The host seeds
// this with an adapter over the renderer plugin data registry; the SDK
// never imports the registry directly (wrong package boundary).
export interface PluginDataStore {
  get(
    pluginId: string,
    key: string
  ): { readonly exposed: boolean; readonly value: unknown };
  subscribe(
    pluginId: string,
    key: string,
    onStoreChange: () => void
  ): () => void;
  set(pluginId: string, key: string, value: unknown): void;
}

export const PluginDataStoreContext = createContext<PluginDataStore | null>(
  null
);

// Subscription-shaped rather than a boolean: a keep-alive page re-render is a
// full redraw, so consumers must react in an effect without rendering.
export interface PluginPageActivation {
  isActive(): boolean;
  subscribe(onChange: () => void): () => void;
}

export const PluginPageActivationContext =
  createContext<PluginPageActivation | null>(null);
