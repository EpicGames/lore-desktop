// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Non-React slot contribution contract. A JsComponent is a factory that
// receives a host-owned container element, the slot's current props, and a
// mount-scoped context, and returns a JsInstance. The host calls the factory
// once per mount — each row in a list gets its own instance, its own ctx,
// and its own DOM container.
//
// JsInstance.update is conditionally required: when the slot tag carries
// real per-item props (e.g. file-row.actions with { filePath, nodeType }),
// the host will call update(nextProps) on prop changes instead of
// remounting. Chrome tags with EmptySlotProps never receive prop updates,
// so update is optional for them. The conditional type uses keyof P to
// distinguish: a non-empty P (has at least one key) requires update; an
// empty P (keyof P is never) makes it optional.

import type {
  AllDataKeys,
  AllDataValue,
  PluginContract,
} from "./pluginContract";
import type {
  Disposable,
  HostData,
  HostDataArgs,
  PluginCommandsNamespace,
  PluginEvents,
  PluginLog,
  UntypedKey,
} from "./types";

// Keys that have an entry in HostDataArgs (parameterized).
type ParameterizedDataKey = keyof HostDataArgs & keyof HostData & string;

// Keys that do NOT have an entry in HostDataArgs (argument-less).
type SimpleDataKey = Exclude<keyof HostData, ParameterizedDataKey>;

// Data-plane surface for JsComponents. Mirrors the renderer activation
// context's data namespace: own keys, host keys (both arities), and the
// UntypedKey escape hatch. Own keys are implicitly allowed; foreign
// `plugin:<id>/<key>` reads require a `data:plugin:<id>/<key>` grant;
// a denial returns undefined (indistinguishable from an absent key).
// Subscriptions are auto-disposed by the host on unmount.
//
// get() always returns a Promise — host keys may require async resolution
// (store label registry). This matches MainDataNamespace and
// RendererDataNamespace.
export interface JsComponentData<C extends PluginContract> {
  // Contract-typed own-key read.
  get<K extends AllDataKeys<C>>(key: K): Promise<AllDataValue<C, K>>;
  // Host-key overloads (argument-less).
  get<K extends SimpleDataKey>(key: K): Promise<HostData[K]>;
  // Host-key overloads (parameterized — args required).
  get<K extends ParameterizedDataKey>(
    key: K,
    args: HostDataArgs[K]
  ): Promise<HostData[K]>;
  // Escape hatch for foreign keys.
  get<V = never>(key: UntypedKey<V>, args?: unknown): Promise<V>;

  // Contract-typed own-key subscription. The callback fires immediately
  // with the current value (replay-1) and on every subsequent change.
  // Returns a Disposable the author may call early, but the host disposes
  // it on unmount regardless.
  on<K extends AllDataKeys<C>>(
    key: K,
    cb: (value: AllDataValue<C, K>) => void
  ): Disposable;
  // Host-key overloads (argument-less).
  on<K extends SimpleDataKey>(
    key: K,
    cb: (value: HostData[K]) => void
  ): Disposable;
  // Host-key overloads (parameterized — args required).
  on<K extends ParameterizedDataKey>(
    key: K,
    args: HostDataArgs[K],
    cb: (value: HostData[K]) => void
  ): Disposable;
  // Escape hatch for foreign keys.
  on<V = never>(
    key: UntypedKey<V>,
    cbOrArgs: ((value: NoInfer<V>) => void) | unknown,
    cb?: (value: NoInfer<V>) => void
  ): Disposable;
}

// Commands surface for JsComponents — call and stream only. Registration
// is a main-side concern; renderer surfaces cannot register commands.
// When the owning plugin is dormant (not yet activated), calls reject
// with a descriptive error rather than throwing synchronously.
export type JsComponentCommands = Pick<
  PluginCommandsNamespace,
  "call" | "stream"
>;

// Events surface for JsComponents — subscribe and emit. Same semantics
// as the activation context's events namespace.
// When the owning plugin is dormant, subscriptions are buffered and
// replayed once the plugin activates; emit is silently dropped.
export type JsComponentEvents = Pick<PluginEvents, "on" | "emit">;

// Mount-scoped context provided by the host. Subscriptions made through
// ctx.data / ctx.events are automatically disposed when the host unmounts
// the instance.
export interface JsComponentContext<C extends PluginContract> {
  // The owning plugin's id — needed for foreign-key resolution and logging.
  readonly pluginId: string;
  // Scoped logger — same PluginLog shape used by ctx.log / reg.log elsewhere.
  readonly log: PluginLog;
  // Plugin data plane — read and subscribe to own and foreign keys.
  readonly data: JsComponentData<C>;
  // Command plane — call and stream commands. No registration from the renderer.
  readonly commands: JsComponentCommands;
  // Event plane — subscribe to and emit events.
  readonly events: JsComponentEvents;
  // Register a disposable that the host will call on unmount. Use for
  // author-created resources (timers, animation frames, DOM listeners)
  // whose lifetime is tied to the mount. Subscriptions made through
  // ctx.data and ctx.events are auto-disposed by the host and do NOT
  // need registering here.
  onDispose(disposable: Disposable): void;
}

// Conditional instance shape: update is required when P has keys,
// optional when P is empty (keyof P extends never).
//
// The `then` brand prevents async factories from compiling: an async
// function returns Promise<JsInstance<P>>, which has a real `then` method.
// The `never` type on `then?` makes that assignment a type error. Authors
// who need async work should do it inside the factory body and update the
// DOM imperatively when it resolves, checking a `disposed` flag so a late
// resolution after unmount is a no-op.
export type JsInstance<P> = {
  dispose?(): void;
  // Async-factory guard: Promise has `then`, so an async factory's return
  // type (Promise<JsInstance>) is rejected because Promise.then is not
  // assignable to `never`. Synchronous factories never set `then`.
  then?: never;
} & (keyof P extends never
  ? { update?(props: P): void }
  : { update(props: P): void });

// Factory signature: receives the container element, initial props, and
// a mount-scoped context. Returns an instance that the host manages.
// C defaults to PluginContract so existing unparameterized usage compiles.
export type JsComponent<P, C extends PluginContract> = (
  el: HTMLElement,
  props: P,
  ctx: JsComponentContext<C>
) => JsInstance<P>;
