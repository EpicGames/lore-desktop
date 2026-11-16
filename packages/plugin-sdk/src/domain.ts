// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Domain declarations — the single place a provider defines keys, types,
// gates, and implementations together. The SDK exports exactly ONE
// constructor (defineDomain, for plugin backends). The host-internal
// constructors (defineRendererDomain / defineMainDomain) live in host code
// and are never exported here: not being importable from the SDK is the
// trust boundary.

export type DomainSource = "renderer" | "main" | "plugin";

// Every plugin-owned key carries the plugin prefix in full. The host
// validates at registration/emit time that the prefix matches the caller's
// own `plugin:<id>/`.
export type PluginKey = `plugin:${string}/${string}`;

// Declares an event's payload type in a domain's `events` section when there
// is no host-side binding (plugin and host-main events are emitted by code,
// not derived from store actions). `$type` is a phantom — never set at
// runtime, present only so Infer* can recover T.
export interface EventPayloadDecl<T> {
  readonly $kind: "payload";
  readonly $type: T;
}

export function payload<T>(): EventPayloadDecl<T> {
  return { $kind: "payload" } as EventPayloadDecl<T>;
}

// Second argument every command implementation receives. The signal aborts
// on cancel() and on caller teardown.
export interface CommandInvocationContext {
  readonly signal: AbortSignal;
  // Claimed identity of the calling plugin. Present on cross-plugin calls;
  // policy-grade, not proof-grade — lets providers self-police (ref 22808).
  readonly caller?: string;
}

// Plugin command implementations are hostless — they close over module
// state. Promise/plain → unary result via commands.call;
// AsyncIterable → streaming items via commands.stream.
export type PluginCommandImpl = (
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- contravariant parameter: `any` lets concrete impls narrow their args type
  args: any,
  ctx: CommandInvocationContext
) => unknown;

export interface PluginDomainInput {
  readonly events?: Record<PluginKey, EventPayloadDecl<unknown>>;
  readonly commands?: Record<PluginKey, PluginCommandImpl>;
}

// A domain is its declaration plus a source brand fixed by the constructor.
// Routing follows the brand; callers never see it.
export type Domain<D, Src extends DomainSource> = D & { readonly $source: Src };

export type AnyPluginDomain = Domain<PluginDomainInput, "plugin">;

// The only SDK-exported constructor. Plugins register the result via
// `ctx.register(domain)` in activate(); the host disposes it on deactivate.
export function defineDomain<const D extends PluginDomainInput>(
  domain: D
): Domain<D, "plugin"> {
  return { ...domain, $source: "plugin" } as Domain<D, "plugin">;
}

// --- Inference helpers -------------------------------------------------
// `$`-prefixed keys are section metadata and are excluded from every
// inferred map.

type NonDollar<K> = K extends `$${string}` ? never : K;

// AsyncIterable → streaming `{ args; item }`, everything else → unary
// `{ args; result }`.
type CommandShapeOf<A, R> = [R] extends [AsyncIterable<infer T>]
  ? { args: A; item: T }
  : { args: A; result: Awaited<R> };

// Renderer data sections: entries are bare selectors `(state) => value` or
// object-form `{ select, ensure? }`. Object-form entries support an
// optional `ensure(host)` cold-start hook that fires once per (key, args)
// on first access. Parameterized entries use `{ select: (state, args) => V }`
// — the registry caches a memoized selector per argsHash.
export type InferData<S> = {
  [K in keyof S as NonDollar<K & string>]: S[K] extends {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- matching any selector's state parameter
    select: (state: any, ...rest: infer _R) => infer V;
  }
    ? V
    : S[K] extends (
          // eslint-disable-next-line @typescript-eslint/no-explicit-any -- matching any selector's state parameter
          state: any
        ) => infer V
      ? V
      : never;
};

// Events sections: entries are either payload<T>() declarations or host-side
// bindings — both carry the `$type` phantom.
export type InferEvents<S> = {
  [K in keyof S as NonDollar<K & string>]: S[K] extends {
    readonly $type: infer T;
  }
    ? T
    : never;
};

// Plugin commands: args is the FIRST parameter (impls are hostless).
export type InferCommands<S> = {
  [K in keyof S as NonDollar<K & string>]: S[K] extends (
    args: infer A,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- rest params irrelevant to the shape
    ...rest: any[]
  ) => infer R
    ? CommandShapeOf<A, R>
    : never;
};

// Host commands: args is the SECOND parameter (impls receive a host first).
export type InferHostCommands<S> = {
  [K in keyof S as NonDollar<K & string>]: HostCommandShape<S[K]>;
};

type HostCommandShape<F> = F extends (
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- host parameter differs per constructor
  host: any,
  args: infer A,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- rest params irrelevant to the shape
  ...rest: any[]
) => infer R
  ? CommandShapeOf<A, R>
  : never;

// --- Contract-binding checker types ------------------------------------
// Domain files use `satisfies DataImplsFor<X>` etc. to bind their
// implementations to the authored contract. These are type-only — no
// runtime code.

// Data section: each key is either a bare selector `(state) => V` or an
// object-form `{ select: (state, args?) => V; ensure?: (host, args?) => void }`.
// The `any` state param is intentional — contravariance lets concrete
// `(s: RootState) => V` selectors be assignable.
export type DataImplsFor<D> = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- contravariant state param: concrete `(s: RootState) => V` must be assignable
  [K in keyof D]: ((state: any) => D[K]) | DataEntryObject<D[K]>;
};

// Object-form data entry. `select` is the selector (optionally
// parameterized); `ensure` is a cold-start hook that fires once per
// (key, argsHash) on first get/on — it warms the backing slice (e.g.
// dispatches a fetch thunk) but MUST NOT delay the resolve/replay.
// For parameterized keys, `ensure` receives the same args as `select`
// so it can warm the correct slice entry (not just the "selected" one).
export interface DataEntryObject<V> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- contravariant state + args params
  select: (state: any, ...args: any[]) => V;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- host shape varies per constructor; args shape varies per entry
  ensure?: (host: any, args?: any) => void;
}

// Events section: each key must carry a `$type` phantom matching the
// contract payload. Both `payload<T>()` declarations and renderer
// `RendererEventBinding<T>` satisfy this shape.
export type EventBindingsFor<E> = {
  [K in keyof E]: { readonly $type: E[K] };
};

// Host command section: each key is a bare impl function. Unary entries
// (`{ args; result }`) may return Promise<R> | R; streaming entries
// (`{ args; item }`) must return AsyncIterable<I>.
export type HostCommandImplsFor<C> = {
  [K in keyof C]: C[K] extends { args: infer A; result: infer R }
    ? (
        // eslint-disable-next-line @typescript-eslint/no-explicit-any -- contravariant host param
        host: any,
        args: A,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any -- ctx param varies
        ...rest: any[]
      ) => Promise<R> | R
    : C[K] extends { args: infer A; item: infer I }
      ? (
          // eslint-disable-next-line @typescript-eslint/no-explicit-any -- contravariant host param
          host: any,
          args: A,
          // eslint-disable-next-line @typescript-eslint/no-explicit-any -- ctx param varies
          ...rest: any[]
        ) => AsyncIterable<I>
      : never;
};
