// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type { RendererDataNamespace } from "../data";
import type { BrandedJsComponent } from "../defineJsComponent";
import type { PluginContract } from "../pluginContract";
import type {
  BrandedLazySlot,
  EmptySlotProps,
  PageProvideOptions,
  PageTag,
  SlotComponentType,
  SlotProps,
  SlotProvideOptions,
  SlotTag,
} from "../slots";
import type {
  DeactivationContext,
  Disposable,
  PluginCommandsNamespace,
  PluginEvents,
  PluginLog,
  PluginSource,
} from "../types";

// --- Brand ---------------------------------------------------------------
// Separate symbol from the main entry's brand so the loader can distinguish
// a renderer entry from a main entry — both are branded plain objects, but
// they serve different lifecycle phases and must not be confused.

const PLUGIN_RENDERER_BRAND: unique symbol = Symbol.for(
  "lore.plugin.rendererEntry"
);

// --- RendererRegistrar ---------------------------------------------------
// Carries `log` so register() can emit diagnostics even when the plugin
// never activates. The renderer has no eager-activation concept (all
// renderer entries run at boot).

export interface RendererRegistrar<C extends PluginContract> {
  readonly log: PluginLog;

  // Register a slot contribution. The tag selects a host mount point;
  // the component's props must match the tag's declared props type, and
  // opts.mode (if given) must be within the tag's allowedModes.
  // Three-way union: React component, branded lazy loader, or branded
  // JsComponent factory. The props check and mode check apply to all
  // three arms.
  // Returns a Disposable that removes the contribution on dispose().
  provide<T extends SlotTag>(
    tag: T,
    component:
      | SlotComponentType<SlotProps<T>>
      | BrandedLazySlot<SlotProps<T>, C>
      | BrandedJsComponent<SlotProps<T>, C>,
    opts?: SlotProvideOptions<T>
  ): Disposable;

  // Register a page contribution. The tag is `page:<id>` where `<id>` is
  // plugin-chosen. The body is propless, and may be a React component, a
  // branded lazy loader, or a branded JsComponent factory (the tab paints
  // from opts.nav before the body loads). A lazy loader may itself resolve
  // either a React component or a JsComponent — see BrandedLazySlot.
  // opts.nav is required — it carries the tab chrome. Modes are
  // meaningless for pages; keepAlive is a declaration.
  // Overload ordering: SlotTag (closed union) is checked first; PageTag
  // (open template literal) catches `page:*` strings that don't match
  // any SlotTag member.
  provide(
    tag: PageTag,
    body:
      | SlotComponentType<EmptySlotProps>
      | BrandedLazySlot<EmptySlotProps, C>
      | BrandedJsComponent<EmptySlotProps, C>,
    opts: PageProvideOptions
  ): Disposable;
}

// --- RendererActivationContext -------------------------------------------
// Carries only what genuinely makes sense in a renderer process.
// Excluded from MainActivationContext:
//   - pluginPath / pluginDataPath — filesystem paths; the renderer is
//     sandboxed and cannot access the filesystem directly.
//   - register(domain) — domain registration is a main-process concept
//     (IPC handlers, command dispatch). The renderer equivalent is
//     RendererRegistrar.provide().

export interface RendererActivationContext<C extends PluginContract> {
  readonly pluginId: string;
  readonly pluginVersion: string;
  readonly source: PluginSource;
  readonly log: PluginLog;
  readonly data: RendererDataNamespace<C>;
  // Call and stream commands. No registration from the renderer.
  readonly commands: PluginCommandsNamespace;
  // Subscribe to and emit events.
  readonly events: PluginEvents;
}

// --- PluginRendererEntry -------------------------------------------------

export interface PluginRendererEntry<C extends PluginContract> {
  // `undefined` not `void`: TS allows `() => void` callbacks to return
  // anything (the caller ignores it), so `void` would let an async
  // register() slip through. `undefined` makes `return Promise.resolve()`
  // a compile error — synchronous-ness is enforced by the type system.
  register(reg: RendererRegistrar<C>): undefined;
  activate?(ctx: RendererActivationContext<C>): void | Promise<void>;
  deactivate?(ctx: DeactivationContext): void | Promise<void>;
}

// Branded at runtime but the brand is non-enumerable — invisible to
// JSON.stringify, Object.keys, for…in, and spread.
type BrandedPluginRendererEntry<C extends PluginContract> =
  PluginRendererEntry<C> & {
    readonly [PLUGIN_RENDERER_BRAND]: true;
  };

// --- Factory -------------------------------------------------------------

export function definePluginRenderer<C extends PluginContract>(
  factory: () => PluginRendererEntry<C>
): BrandedPluginRendererEntry<C> {
  if (typeof factory !== "function") {
    throw new TypeError(
      `definePluginRenderer(): expected a factory function, received ${typeof factory}`
    );
  }
  const entry = factory();
  if (typeof entry.register !== "function") {
    throw new TypeError(
      "definePluginRenderer(): factory must return an object with a register() function"
    );
  }
  if (entry.activate !== undefined && typeof entry.activate !== "function") {
    throw new TypeError(
      "definePluginRenderer(): activate, when present, must be a function"
    );
  }
  if (
    entry.deactivate !== undefined &&
    typeof entry.deactivate !== "function"
  ) {
    throw new TypeError(
      "definePluginRenderer(): deactivate, when present, must be a function"
    );
  }
  // Converts an opaque engine TypeError ("Cannot define property …, object
  // is not extensible") into an actionable one naming the SDK function.
  if (!Object.isExtensible(entry)) {
    throw new TypeError(
      "definePluginRenderer(): the object returned by the factory is frozen or " +
        "non-extensible, so the entry cannot be branded. Return a plain, " +
        "extensible object literal."
    );
  }
  Object.defineProperty(entry, PLUGIN_RENDERER_BRAND, {
    value: true,
    enumerable: false,
    writable: false,
    configurable: false,
  });
  return entry as BrandedPluginRendererEntry<C>;
}

// --- Type guard ----------------------------------------------------------
// Exported so the loader can discriminate without reaching into SDK
// internals. Uses `never` as the contract parameter — the loader does not
// need the concrete contract type to route the entry. Tests only the
// brand — the branders use Object.defineProperty, which works on functions
// as well as objects, so a typeof === "object" gate would make a branded
// function fail its own predicate.

export function isPluginRendererEntry(
  value: unknown
): value is PluginRendererEntry<never> {
  return (
    value != null &&
    (value as Record<symbol, unknown>)[PLUGIN_RENDERER_BRAND] === true
  );
}
