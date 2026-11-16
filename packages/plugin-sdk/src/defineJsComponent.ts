// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Brands a JsComponent factory with a non-enumerable symbol so the host
// can unambiguously identify it at mount time. Mirrors lazySlot's branding
// mechanism: null-prototype carrier, non-enumerable symbol property, and a
// companion type guard.
//
// The brand is necessary because a JsComponent factory is a function —
// indistinguishable from a React component by typeof alone. Arity sniffing
// was tried and broke four of five chrome tags (zero-arity components
// collide with zero-arity factories). The symbol brand is the only
// reliable discrimination mechanism.

import type { JsComponent } from "./jsComponent";
import type { PluginContract } from "./pluginContract";

const JS_COMPONENT_BRAND: unique symbol = Symbol.for("lore.plugin.jsComponent");

// Branded wrapper. The brand property is non-enumerable at runtime but
// present in the type so provide() can discriminate at compile time.
export interface BrandedJsComponent<P, C extends PluginContract> {
  readonly [JS_COMPONENT_BRAND]: true;
  readonly __factory: JsComponent<P, C>;
  // Phantom property — never set at runtime. Forces nominal distinction
  // between contracts so provide() rejects a component branded against a
  // different plugin's contract (Job 1c).
  readonly __contract?: C;
}

// Low-level branding helper. Both defineJsComponent and the curried
// createJsComponent factory delegate here.
function brandFactory<P, C extends PluginContract>(
  factory: JsComponent<P, C>
): BrandedJsComponent<P, C> {
  if (typeof factory !== "function") {
    throw new TypeError(
      `defineJsComponent(): expected a factory function, received ${typeof factory}`
    );
  }
  const branded: BrandedJsComponent<P, C> = Object.create(null);
  Object.defineProperty(branded, JS_COMPONENT_BRAND, {
    value: true,
    enumerable: false,
    writable: false,
    configurable: false,
  });
  Object.defineProperty(branded, "__factory", {
    value: factory,
    enumerable: false,
    writable: false,
    configurable: false,
  });
  return branded;
}

// Author-facing factory. Wraps a JsComponent in a branded object so the
// host can unambiguously identify it as a non-React contribution.
// C is required — omitting it is a compile error. Use createJsComponent<C>()
// to bind the contract once per plugin and avoid restating it per component.
export function defineJsComponent<P, C extends PluginContract>(
  factory: JsComponent<P, C>
): BrandedJsComponent<P, C> {
  return brandFactory(factory);
}

// Curried factory: binds the contract type parameter once at module level
// so call sites infer P from the factory argument without explicit generic
// annotation. Sibling of createPluginDataHook<C>() — same reasoning:
// TypeScript cannot infer C from the factory alone, so binding it once
// avoids restating the contract in every component file.
//
// Usage:
//   const jsComponent = createJsComponent<MyContract>();
//   export const myWidget = jsComponent<EmptySlotProps>((el, props, ctx) => { ... });
export function createJsComponent<C extends PluginContract>(): <P>(
  factory: JsComponent<P, C>
) => BrandedJsComponent<P, C> {
  return <P>(factory: JsComponent<P, C>) => brandFactory(factory);
}

// Runtime type guard for the host to check at mount time. Tests only the
// brand — the branders use Object.defineProperty, which works on functions
// as well as objects, so a typeof === "object" gate would make a branded
// function fail its own predicate.
export function isJsComponent(
  value: unknown
): value is BrandedJsComponent<unknown, PluginContract> {
  return (
    value != null &&
    (value as Record<symbol, unknown>)[JS_COMPONENT_BRAND] === true
  );
}
