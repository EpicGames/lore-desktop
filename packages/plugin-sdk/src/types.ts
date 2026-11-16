// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Core plugin SDK types — the author-facing contract. The host parses each
// plugin's package.json into a PluginManifest, constructs a
// PluginActivationContext, and invokes the plugin's activate(context).

import type {
  HostCommandsContract,
  HostDataArgsContract,
  HostDataContract,
  HostEventsContract,
} from "./contract";
import type { AnyPluginDomain } from "./domain";

export type LogLevel = "info" | "warn" | "error" | "debug";

export interface Disposable {
  dispose(): void;
}

export interface PluginLog {
  info(...args: unknown[]): void;
  warn(...args: unknown[]): void;
  error(...args: unknown[]): void;
  debug(...args: unknown[]): void;
}

export type PluginSource = "bundled" | "user" | "dev";

// Trust tier derived from source at parse time: bundled/dev → verified,
// user → unsigned.
export type PluginTrust = "verified" | "unsigned";

// Handed to plugin.activate(context). The plugin pushes Disposables onto
// subscriptions, and the host disposes them before calling deactivate().
export interface PluginActivationContext {
  readonly pluginId: string;
  readonly pluginVersion: string;
  readonly pluginPath: string;
  // <host userData>/plugin-data/<encodeURIComponent(pluginId)>, created
  // before activate(). See MainActivationContext.pluginDataPath.
  readonly pluginDataPath: string;
  readonly source: PluginSource;
  readonly subscriptions: Disposable[];
  // Registers a plugin domain (events + command impls); auto-disposed on deactivate.
  register(domain: AnyPluginDomain): Disposable;
}

// One shared type for both main and renderer deactivate(). No contract
// parameter: teardown carries no contract-specific surface. Deliberately
// narrow — during teardown ctx.data.expose(), ctx.data.on(),
// ctx.events.on(), and ctx.register(domain) must be compile errors, not
// runtime ones, matching MainRegistrar's posture. log is the universal
// teardown need; the rare deliberate case (a commands.call or DataHandle.set
// during teardown) remains possible by capturing the capability in
// activate(), making retention past its phase visible in the source.
export interface DeactivationContext {
  readonly log: PluginLog;
}

// Host-owned navigation scopes a page contribution may target.
export const HostNavScopes = {
  RepositoryTabs: "repository-tabs",
} as const;
export type HostNavScopeName =
  (typeof HostNavScopes)[keyof typeof HostNavScopes];

// Host tabs a page may target via `nav.contributesTo`. The parser validates
// against this allow-list, so non-listed tabs reject.
export const TargetableHostTabs = {
  Branches: "branches",
} as const;
export type TargetableHostTabId =
  (typeof TargetableHostTabs)[keyof typeof TargetableHostTabs];

// Discriminator for the contribution union. Restoring to a real union
// Restoring to a real union (the union had collapsed to one member when
// the widget tier was removed).
export type ContributionKind = "page" | "slot";

// Plugin-owned page contribution. The host dynamically imports `src` and mounts
// the default export at a dedicated route, wrapped in the plugin's scoped bridge
// and an error boundary. `nav.scope` names a host-owned navigation scope;
// `nav.label`/`nav.icon` drive the tab.
export interface PageContribution {
  readonly kind: "page";
  readonly pluginId: string;
  readonly id: string;
  readonly src: string;
  readonly nav: {
    readonly scope: HostNavScopeName;
    readonly label: string;
    readonly icon: string;
    readonly priority?: number;
    // When present, the page renders as an alternate view inside the named
    // host tab's switcher rather than its own tab; `label`/`description`
    // become the view's label and switcher subtitle.
    readonly contributesTo?: TargetableHostTabId;
    readonly description?: string;
    // Become the target tab's default view (shown on tab click) instead of the
    // built-in, which stays reachable via the switcher.
    readonly defaultView?: boolean;
  };
  // Optional per-page lifecycle knobs. Nested so future knobs slot in without
  // restructuring; omitted entirely when no `lifecycle` was declared.
  readonly lifecycle?: {
    readonly keepAlive?: boolean;
  };
}

// Runtime-registered slot contribution. Unlike PageContribution (declared in
// the manifest), slot contributions are registered via RendererRegistrar.provide()
// during register() and stored in the contribution registry, not the Redux slice.
export interface SlotContribution {
  readonly kind: "slot";
  readonly pluginId: string;
  readonly id: string;
  readonly tag: string;
  readonly mode: string;
}

export type AnyContribution = PageContribution | SlotContribution;

// The parsed representation of a plugin's package.json — npm fields at the top
// level plus Lore-specific fields (nested under "plugin" in the raw file),
// flattened. `trust` is derived from `PluginSource` at parse time and is the
// single authority every downstream gate reads.
export interface PluginManifest {
  readonly id: string;
  readonly version: string;
  readonly description?: string;
  readonly enginesLore: string;
  readonly main: string;
  readonly renderer?: string;
  readonly access: readonly string[];
  readonly trust: PluginTrust;
}

// A plugin's entry module exports these two functions. Both may be sync
// or async; the host awaits the returned promise.
export interface PluginModule {
  activate(context: PluginActivationContext): void | Promise<void>;
  deactivate?(): void | Promise<void>;
}

// Payload delivered to `bridge.lore.on` handlers. Each event carries the
// `commandId` of the originating `lore.send` call (caller-chosen, opaque to
// the host), the `commandName`, and the raw `event`. Handlers filter by
// `commandId` to correlate outbound-to-inbound.
export interface LoreCallbackPayload {
  readonly commandId: string;
  readonly commandName: string;
  readonly event: unknown;
}

export type CommandHandler = (args?: unknown) => unknown | Promise<unknown>;

// Host event keys are authored in ./contract (dotted grammar like
// `repository.opened`); plugin keys join via declaration merging with
// the `plugin:<id>/<key>` prefix.
export interface HostEvents extends HostEventsContract {}

export type EventType = keyof HostEvents;

// Escape-hatch key: `never` unless the caller explicitly supplies the type
// parameter (no inference site exists for it), so out-of-graph string keys
// require an explicit generic and plain typos still fail to compile.
export type UntypedKey<T> = [T] extends [never] ? never : string;

// Handlers always receive an array, even for single events. Same-type events
// within a 16ms window are coalesced.
export type EventHandler<T extends EventType = EventType> = (
  payloads: HostEvents[T][]
) => void;

// Occurrence surface. `on` never replays — you only see what happens after
// subscribing (contrast with data.on).
export interface PluginEvents {
  on<K extends keyof HostEvents & string>(
    key: K,
    cb: (payloads: HostEvents[K][]) => void
  ): Disposable;
  // Escape hatch for keys outside this program's type graph (cross-plugin,
  // or host keys until the contract is distributed): events.on<P>(key, cb).
  on<P = never>(
    key: UntypedKey<P>,
    cb: (payloads: NoInfer<P>[]) => void
  ): Disposable;
  // Bare key required — the host auto-prefixes `plugin:<self>/`. Passing a
  // `plugin:`-prefixed key is a type error (and a runtime no-op: it would
  // produce a double-prefixed key like `plugin:self/plugin:other/x`).
  emit<K extends keyof HostEvents & string>(
    key: K extends `plugin:${string}` ? never : K,
    payload: HostEvents[K]
  ): void;
  // Escape hatch: events.emit<P>(bareKey, payload). The `plugin:` prefix
  // guard applies here too — bare keys only.
  emit<P = never>(
    key: UntypedKey<P> extends `plugin:${string}` ? never : UntypedKey<P>,
    payload: NoInfer<P>
  ): void;
}

// Host-curated data keys (dot-form, domain.value). Read via `bridge.data`:
// get is a one-shot read, on always replays the current value on subscribe.
// Host keys are authored in ./contract; plugin keys join via augmentation.
export interface HostData extends HostDataContract {}

// Companion map for parameterized data keys. When a key appears here, the
// data.get/on overloads require the args parameter. Keys NOT in this map
// are argument-less (the existing default).
export interface HostDataArgs extends HostDataArgsContract {}

// Entries are `{ args; result }` (unary) or `{ args; item }` (streaming)
// shapes. Host keys are authored in ./contract; plugin keys join via
// declaration merging.
export interface HostCommands extends HostCommandsContract {}

export type HostCommandName = keyof HostCommands & string;

export type HostCommandArgs<K extends HostCommandName> =
  HostCommands[K] extends { args: infer A } ? A : never;

export type HostCommandResult<K extends HostCommandName> =
  HostCommands[K] extends { result: infer R } ? R : never;

export type HostCommandItem<K extends HostCommandName> =
  HostCommands[K] extends { item: infer I } ? I : never;

// Key partitions — assignable to HostCommandName.
export type UnaryHostCommandName = {
  [K in HostCommandName]: HostCommands[K] extends { result: unknown }
    ? K
    : never;
}[HostCommandName];

export type StreamingHostCommandName = {
  [K in HostCommandName]: HostCommands[K] extends { item: unknown } ? K : never;
}[HostCommandName];

export interface StreamCallbacks<I> {
  next?(value: I): void;
  error?(err: Error): void;
  complete?(): void;
}

// Resolves on complete, rejects on error. cancel() resolves the handle
// (does not reject).
export interface StreamHandle extends PromiseLike<void> {
  cancel(): void;
}

// Escape-hatch shapes for the explicit generic overloads.
export interface CommandShape {
  args: unknown;
  result: unknown;
}

export interface StreamShape {
  args: unknown;
  item: unknown;
}

export interface CommandCallOptions {
  signal?: AbortSignal;
}

// call = unary Promise plane with AbortSignal cancellation.
// stream = push plane; handle is awaitable for completion (void) + cancel.
export interface PluginCommands {
  call<K extends UnaryHostCommandName>(
    key: K,
    args: HostCommandArgs<K>,
    opts?: CommandCallOptions
  ): Promise<HostCommandResult<K>>;
  // Escape hatch: commands.call<{ args: A; result: R }>(key, args).
  call<S extends CommandShape = never>(
    key: UntypedKey<S>,
    args: NoInfer<S>["args"],
    opts?: CommandCallOptions
  ): Promise<NoInfer<S>["result"]>;

  stream<K extends StreamingHostCommandName>(
    key: K,
    args: HostCommandArgs<K>,
    cbs?: StreamCallbacks<HostCommandItem<K>>
  ): StreamHandle;
  // Escape hatch: commands.stream<{ args: A; item: I }>(key, args, cbs).
  stream<S extends StreamShape = never>(
    key: UntypedKey<S>,
    args: NoInfer<S>["args"],
    cbs?: StreamCallbacks<NoInfer<S>["item"]>
  ): StreamHandle;
}

// The plugin-facing commands namespace. Identical to PluginCommands (call +
// stream); the separate type exists so the bridge factory can narrow the
// shape it exposes.
export interface PluginCommandsNamespace extends PluginCommands {}

// Error classes. Plugins may check `err instanceof X` or `err.name === "X"`.
export class CommandNotFound extends Error {
  constructor(commandName: string) {
    super(`Command not found: ${commandName}`);
    this.name = "CommandNotFound";
  }
}

export class CommandNamespaceViolation extends Error {
  constructor(pluginId: string, commandName: string) {
    super(
      `Plugin ${pluginId} cannot register "${commandName}": name must begin with "${pluginId}."`
    );
    this.name = "CommandNamespaceViolation";
  }
}

export class CommandAlreadyRegistered extends Error {
  constructor(commandName: string) {
    super(`Command already registered: ${commandName}`);
    this.name = "CommandAlreadyRegistered";
  }
}

export class ContributionAlreadyRegistered extends Error {
  constructor(pluginId: string, contributionId: string) {
    super(
      `Plugin ${pluginId} has already registered contribution "${contributionId}"`
    );
    this.name = "ContributionAlreadyRegistered";
  }
}

export class CommandNameInvalid extends Error {
  constructor(commandName: string) {
    super(
      `Invalid command name ${JSON.stringify(commandName)}: expected "<pluginId>.<command>"`
    );
    this.name = "CommandNameInvalid";
  }
}

// Across the plugin channel, call errors serialize as strings, so consumers
// should match by name/message rather than instanceof.
export class GrantDenied extends Error {
  readonly pluginId: string;
  readonly grant: string;
  readonly verb: "data" | "events" | "call";
  readonly key: string;
  constructor(pluginId: string, verb: "data" | "events" | "call", key: string) {
    const grant = `${verb}:${key}`;
    super(
      `Plugin ${pluginId} denied: missing grant "${grant}" (${verb} "${key}")`
    );
    this.name = "GrantDenied";
    this.pluginId = pluginId;
    this.grant = grant;
    this.verb = verb;
    this.key = key;
  }
}
