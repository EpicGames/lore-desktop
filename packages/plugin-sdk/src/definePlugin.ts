// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type { MainDataNamespace } from "./data";
import type { AnyPluginDomain } from "./domain";
import type { PluginContract } from "./pluginContract";
import type {
  DeactivationContext,
  Disposable,
  PluginCommandsNamespace,
  PluginEvents,
  PluginLog,
  PluginSource,
} from "./types";

// --- Brand ---------------------------------------------------------------
// Non-enumerable symbol so the loader can discriminate a definePluginMain
// result from a coincidentally shaped plain object. Exported only for the
// type guard below; plugin authors never touch it.

const PLUGIN_MAIN_BRAND: unique symbol = Symbol.for("lore.plugin.mainEntry");

// --- MainRegistrar -------------------------------------------------------
// Deliberately minimal: register() may opt into eager activation and emit
// diagnostics via `log`. The type exposes no data, events or commands, so
// reaching for them here is a compile error. It cannot stop a plugin doing
// its own Node I/O in register(); nothing in the host enforces that beyond
// convention. Side effects belong in activate().

export interface MainRegistrar<_C extends PluginContract> {
  activateEagerly(): void;
  readonly log: PluginLog;
}

// --- MainActivationContext -----------------------------------------------
// The new-shape activation context. Same fields as PluginActivationContext
// minus `subscriptions` — the new shape disposes explicitly via
// deactivate(); ctx.subscriptions is a legacy affordance removed with the
// old shape in a later CR.

export interface MainActivationContext<C extends PluginContract> {
  readonly pluginId: string;
  readonly pluginVersion: string;
  readonly pluginPath: string;
  // The plugin's private data directory, guaranteed to exist when activate()
  // runs (if it cannot be created, the plugin is not activated):
  // <host userData>/plugin-data/<encodeURIComponent(pluginId)>, identically
  // for bundled, user-installed and dev plugins. Outside the plugin folder by
  // design (that is the signed bundle when packaged, the working tree in dev),
  // so it survives app updates, plugin updates and uninstall. Not derivable
  // from pluginPath — capture it here if deactivate() needs it.
  readonly pluginDataPath: string;
  readonly source: PluginSource;
  readonly log: PluginLog;
  readonly data: MainDataNamespace<C>;
  // Call and stream commands.
  readonly commands: PluginCommandsNamespace;
  // Subscribe to and emit events.
  readonly events: PluginEvents;
  register(domain: AnyPluginDomain): Disposable;
}

// --- PluginMainEntry -----------------------------------------------------

export interface PluginMainEntry<C extends PluginContract> {
  // `undefined` not `void`: TS allows `() => void` callbacks to return
  // anything (the caller ignores it), so `void` would let an async
  // register() slip through. `undefined` makes `return Promise.resolve()`
  // a compile error — synchronous-ness is enforced by the type system.
  register(reg: MainRegistrar<C>): undefined;
  activate(ctx: MainActivationContext<C>): void | Promise<void>;
  // Also runs when activate() throws or rejects, so it must tolerate state
  // that activate() only partly set up.
  deactivate(ctx: DeactivationContext): void | Promise<void>;
}

// Branded at runtime but the brand is non-enumerable — invisible to
// JSON.stringify, Object.keys, for…in, and spread.
type BrandedPluginMainEntry<C extends PluginContract> = PluginMainEntry<C> & {
  readonly [PLUGIN_MAIN_BRAND]: true;
};

// --- Factory -------------------------------------------------------------
// The factory runs immediately, when the host require()s the module — before
// register(), and whether or not the plugin ever activates. Setup placed in
// the factory closure therefore runs at load time; put it in activate().
// Eager so a returned entry missing a callback throws here, naming it.

export function definePluginMain<C extends PluginContract>(
  factory: () => PluginMainEntry<C>
): BrandedPluginMainEntry<C> {
  if (typeof factory !== "function") {
    throw new TypeError(
      `definePluginMain(): expected a factory function, received ${typeof factory}`
    );
  }
  const entry = factory();
  if (typeof entry.register !== "function") {
    throw new TypeError(
      "definePluginMain(): factory must return an object with a register() function"
    );
  }
  if (typeof entry.activate !== "function") {
    throw new TypeError(
      "definePluginMain(): factory must return an object with an activate() function"
    );
  }
  if (typeof entry.deactivate !== "function") {
    throw new TypeError(
      "definePluginMain(): factory must return an object with a deactivate() function"
    );
  }
  // Converts an opaque engine TypeError ("Cannot define property …, object
  // is not extensible") into an actionable one naming the SDK function.
  if (!Object.isExtensible(entry)) {
    throw new TypeError(
      "definePluginMain(): the object returned by the factory is frozen or " +
        "non-extensible, so the entry cannot be branded. Return a plain, " +
        "extensible object literal."
    );
  }
  Object.defineProperty(entry, PLUGIN_MAIN_BRAND, {
    value: true,
    enumerable: false,
    writable: false,
    configurable: false,
  });
  return entry as BrandedPluginMainEntry<C>;
}

// --- Type guard ----------------------------------------------------------
// Exported so the loader can discriminate without reaching into SDK
// internals. Uses `never` as the contract parameter — the loader does not
// need the concrete contract type to route the entry. Tests only the
// brand — the branders use Object.defineProperty, which works on functions
// as well as objects, so a typeof === "object" gate would make a branded
// function fail its own predicate.

export function isPluginMainEntry(
  value: unknown
): value is PluginMainEntry<never> {
  return (
    value != null &&
    (value as Record<symbol, unknown>)[PLUGIN_MAIN_BRAND] === true
  );
}
