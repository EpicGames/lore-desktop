// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type {
  AllDataKeys,
  AllDataValue,
  MainDataKeys,
  MainDataValue,
  PluginContract,
  RendererDataKeys,
  RendererDataValue,
} from "./pluginContract";
import type { Disposable, HostData, HostDataArgs, UntypedKey } from "./types";

// Returned by data.on for plugin-owned keys. onEnd fires when the owning
// plugin deactivates — a distinct signal from "the value became undefined",
// which is what the contract requires.
export interface DataSubscription extends Disposable {
  onEnd(handler: (reason: string) => void): Disposable;
}

// Keys that have an entry in HostDataArgs (parameterized).
type ParameterizedDataKey = keyof HostDataArgs & keyof HostData & string;

// Keys that do NOT have an entry in HostDataArgs (argument-less).
type SimpleDataKey = Exclude<keyof HostData, ParameterizedDataKey>;

// Host-curated data surface. `on` always replays the current value on
// subscribe (replay-1); `get` is a one-shot read. Keys are typed via the
// augmentable HostData map. Parameterized keys (those also in HostDataArgs)
// require an `args` parameter; argument-less keys work as before.
export interface PluginData {
  // Argument-less keys.
  get<K extends SimpleDataKey>(key: K): Promise<HostData[K]>;
  // Parameterized keys — args required.
  get<K extends ParameterizedDataKey>(
    key: K,
    args: HostDataArgs[K]
  ): Promise<HostData[K]>;
  // Escape hatch for keys outside this program's type graph: data.get<V>(key).
  get<V = never>(key: UntypedKey<V>, args?: unknown): Promise<V>;

  // Argument-less keys.
  on<K extends SimpleDataKey>(
    key: K,
    cb: (value: HostData[K]) => void
  ): Disposable;
  // Parameterized keys — args required.
  on<K extends ParameterizedDataKey>(
    key: K,
    args: HostDataArgs[K],
    cb: (value: HostData[K]) => void
  ): Disposable;
  // Escape hatch: data.on<V>(key, cb) or data.on<V>(key, args, cb).
  on<V = never>(
    key: UntypedKey<V>,
    cbOrArgs: ((value: NoInfer<V>) => void) | unknown,
    cb?: (value: NoInfer<V>) => void
  ): Disposable;
}

// --- Plugin-owned data ---------------------------------------------------

// A handle over one plugin-owned data key. Returned by `expose()` so the
// plugin can update or tear down the registration.
export interface DataHandle<V> {
  get(): V;
  set(value: V): void;
  dispose(): void;
}

// The `data` namespace on a MAIN entry's ctx: host reads + own-key expose.
// `expose` is constrained to MainDataKeys<C>, so attempting to expose a
// renderer-only key is a compile error — no extra machinery needed.
//
// get/on carry contract-typed overloads for the plugin's OWN keys (both
// main and renderer sides — cross-process reads are legitimate). These
// overloads precede the host-key overloads so the plugin's own keys
// autocomplete and their value types infer in callbacks. Host-key and
// UntypedKey escape-hatch overloads remain unchanged.
export interface MainDataNamespace<C extends PluginContract> {
  // --- Contract-typed own-key overloads (both sides readable) ---
  get<K extends AllDataKeys<C>>(key: K): Promise<AllDataValue<C, K>>;
  // --- Host-key overloads (inherited from PluginData) ---
  get<K extends SimpleDataKey>(key: K): Promise<HostData[K]>;
  get<K extends ParameterizedDataKey>(
    key: K,
    args: HostDataArgs[K]
  ): Promise<HostData[K]>;
  get<V = never>(key: UntypedKey<V>, args?: unknown): Promise<V>;

  on<K extends AllDataKeys<C>>(
    key: K,
    cb: (value: AllDataValue<C, K>) => void
  ): DataSubscription;
  on<K extends SimpleDataKey>(
    key: K,
    cb: (value: HostData[K]) => void
  ): Disposable;
  on<K extends ParameterizedDataKey>(
    key: K,
    args: HostDataArgs[K],
    cb: (value: HostData[K]) => void
  ): Disposable;
  on<V = never>(
    key: UntypedKey<V>,
    cbOrArgs: ((value: NoInfer<V>) => void) | unknown,
    cb?: (value: NoInfer<V>) => void
  ): Disposable;

  expose<K extends MainDataKeys<C>>(
    key: K,
    initial: MainDataValue<C, K>
  ): DataHandle<MainDataValue<C, K>>;
}

// The `data` namespace on a RENDERER entry's ctx: host reads + own-key expose.
export interface RendererDataNamespace<C extends PluginContract> {
  // --- Contract-typed own-key overloads (both sides readable) ---
  get<K extends AllDataKeys<C>>(key: K): Promise<AllDataValue<C, K>>;
  // --- Host-key overloads (inherited from PluginData) ---
  get<K extends SimpleDataKey>(key: K): Promise<HostData[K]>;
  get<K extends ParameterizedDataKey>(
    key: K,
    args: HostDataArgs[K]
  ): Promise<HostData[K]>;
  get<V = never>(key: UntypedKey<V>, args?: unknown): Promise<V>;

  on<K extends AllDataKeys<C>>(
    key: K,
    cb: (value: AllDataValue<C, K>) => void
  ): DataSubscription;
  on<K extends SimpleDataKey>(
    key: K,
    cb: (value: HostData[K]) => void
  ): Disposable;
  on<K extends ParameterizedDataKey>(
    key: K,
    args: HostDataArgs[K],
    cb: (value: HostData[K]) => void
  ): Disposable;
  on<V = never>(
    key: UntypedKey<V>,
    cbOrArgs: ((value: NoInfer<V>) => void) | unknown,
    cb?: (value: NoInfer<V>) => void
  ): Disposable;

  expose<K extends RendererDataKeys<C>>(
    key: K,
    initial: RendererDataValue<C, K>
  ): DataHandle<RendererDataValue<C, K>>;
}
