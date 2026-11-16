// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Slot type surface for plugin chrome contributions. Each slot tag names a
// host mount point; HostSlotPropsMap maps tags to the props the host will
// pass. SlotMeta carries per-tag compile-time metadata (allowedModes).

import type { BrandedJsComponent } from "./defineJsComponent";
import type { PluginContract } from "./pluginContract";
import type { HostNavScopeName, TargetableHostTabId } from "./types";
import type { ComponentType } from "react";

// --- SlotMode ------------------------------------------------------------
// How a slot contribution composes with the host's default content.
// `replace` is defined for completeness (the host component is named
// OverridableSlot) but no chrome tag currently grants it — granting
// `replace` is a product decision because it lets a plugin delete host UI.

export type SlotMode = "append" | "prepend" | "replace";

// --- Empty slot props -----------------------------------------------------
// Chrome mount points (toolbar, sidebar, content header) sit in generic
// layouts with no item-specific context to pass. An empty interface avoids
// the index-signature problem that Record<string, never> causes when
// intersected with { children?: ReactNode } in OverridableSlotProps.
// Row-level tags (file-row.actions, branch-row.actions, etc.) are the
// natural home for real per-item props — they render inside a list item
// that has the item in scope.

export interface EmptySlotProps {}

// --- Row-level slot props ------------------------------------------------
// Per-item props passed at high-cardinality mount sites. Each carries the
// minimum stable identifiers a plugin needs to address the row — full
// domain objects are deliberately excluded to avoid coupling plugins to
// internal mutable shapes and to keep memo() comparisons cheap (primitives).

export interface FileRowSlotProps {
  // Relative path from the repository root (e.g. "src/main.ts").
  readonly filePath: string;
  // Discriminates files from directories/symlinks so a plugin can
  // conditionally render without needing the full FsNode.
  readonly nodeType: string;
}

export interface BranchRowSlotProps {
  // Branch name — unique within a repository and the canonical identifier
  // used by all Lore SDK operations that target a branch.
  readonly branchName: string;
}

export interface RevisionRowSlotProps {
  // Full revision hash — the immutable, globally unique identifier.
  readonly revisionHash: string;
  // Human-friendly sequential number (e.g. 42). Useful for display but
  // not sufficient as a unique key (local-only revisions can share numbers
  // during conflict).
  readonly revisionNumber: number;
}

// --- Host slot props -----------------------------------------------------
// Each entry maps a tag to the props the host passes at the mount site.
//
// RESERVED — deliberately absent (do NOT add these tags):
//   *.badge  — row decoration (icon/counter beside the item name)
//   *.icon   — row icon override (leading icon slot)
// These are reserved for a future decorator surface with its own layout
// contract (size limits, alignment, interaction model). Without those
// constraints, plugin authors will build icon packs and badge counters as
// per-row action components in *.actions — the demo plugins are what
// authors copy, so shipping the tag without the contract guarantees misuse.
// Decorators are the intended mechanism; *.actions is not the place for
// icons or badges. When the decorator surface ships, these tags will be
// added here with their own prop interfaces and rendering rules.

export interface HostSlotPropsMap {
  "toolbar.main": EmptySlotProps;
  "toolbar.right": EmptySlotProps;
  "content.header": EmptySlotProps;
  "sidebar.header": EmptySlotProps;
  "sidebar.footer": EmptySlotProps;
  "file-row.actions": FileRowSlotProps;
  "branch-row.actions": BranchRowSlotProps;
  "revision-row.actions": RevisionRowSlotProps;
}

// --- Slot prop serializability --------------------------------------------
// Slot props cross process boundaries today (main ↔ renderer IPC) and will
// cross realm boundaries in the future iframe tier (ref 22548). This type
// is the INTERSECTION of what every candidate transport can carry — JSON,
// structuredClone, and postMessage. structuredClone additionally carries
// Date, Map, Set, RegExp, ArrayBuffer; admitting those would bind the tag
// surface to one specific transport choice, and the iframe tier's transport
// is not yet fixed. Widening later is backwards-compatible; narrowing later
// is a breaking change — so start narrow. `undefined` is included because
// optional props (`prop?: string`) produce `T | undefined`, and excluding
// it would reject ordinary optional props.

export type SlotSerializable =
  | string
  | number
  | boolean
  | null
  | undefined
  | readonly SlotSerializable[]
  | { readonly [k: string]: SlotSerializable };

// Structural check that works on interfaces (which lack implicit index
// signatures). Walks `keyof T` instead of requiring assignability to an
// index-signature type. Empty interfaces (no keys) yield `never` from the
// mapped-type indexing; `[never] extends [true]` is true — vacuously
// serializable, which is correct.
// `any` is assignable to the primitive tuple below, so without this arm
// `IsSerializable<any>` is true and a prop typed `any` sails through the
// gate carrying a callback or a Map at runtime. The `0 extends 1 & T` idiom
// is the only way to detect `any`: the intersection collapses to `any` for
// it and to `never` for every other type.
type IsAny<T> = 0 extends 1 & T ? true : false;

type IsSerializable<T> =
  IsAny<T> extends true
    ? false
    : [T] extends [string | number | boolean | null | undefined]
      ? true
      : T extends readonly (infer U)[]
        ? IsSerializable<U>
        : T extends (...args: never[]) => unknown
          ? false
          : T extends object
            ? { [K in keyof T]-?: IsSerializable<T[K]> }[keyof T] extends true
              ? true
              : false
            : false;

// Compile-time gate: every slot tag's props must be serializable. Adding a
// callback, Date, Map, or any other non-serializable field to a tag's props
// interface produces an error naming the offending tag.
type AssertAllSerializable<T extends Record<string, true>> = T;

type SerializableTagMap = AssertAllSerializable<{
  [T in keyof HostSlotPropsMap & string]: IsSerializable<HostSlotPropsMap[T]>;
}>;

// --- Derived helpers -----------------------------------------------------

// SlotTag is derived THROUGH the gate rather than alongside it. Keying off
// SerializableTagMap makes the assertion load-bearing: it cannot be deleted
// as an unused type, and a non-serializable tag breaks SlotTag itself rather
// than a declaration nothing reads. `keyof SerializableTagMap` is exactly
// `keyof HostSlotPropsMap & string`, so this is identity at the value level.
export type SlotTag = keyof SerializableTagMap & string;

export type SlotProps<T extends SlotTag> = HostSlotPropsMap[T];

// --- Per-tag metadata ----------------------------------------------------
// allowedModes is a literal tuple so `T[number]` yields the union of
// permitted modes, and opts.mode is constrained at compile time without
// bespoke conditional types.

export interface SlotMeta<
  Modes extends readonly SlotMode[] = readonly SlotMode[],
> {
  readonly allowedModes: Modes;
}

// Every tag defaults to append + prepend. replace is withheld because it
// lets a plugin delete host UI — a product decision, not an implementation
// one. Row tags especially must not grant replace: a plugin must not be
// able to remove a row's native action buttons.
export type HostSlotMeta = {
  [T in SlotTag]: SlotMeta<readonly ["append", "prepend"]>;
};

export type AllowedModesFor<T extends SlotTag> =
  HostSlotMeta[T]["allowedModes"][number];

// --- Component types for provide() --------------------------------------
// React's own ComponentType: function components, class components, and the
// exotic component objects produced by memo(), forwardRef(), and lazy().
// The previous structural stand-in `(props: P) => unknown` admitted any
// unary function (including non-components) while excluding class
// components, and it invited the `typeof === "function"` runtime test that
// rejected every exotic component at mount. The import is
// type-only and fully erased at emit, so the slot surface remains usable
// from non-React runtime contexts. Residual cost: the root subpath's
// declarations now reference React's types while `react` is an optional
// peer dependency (see package.json peerDependenciesMeta). Accepted because
// provide() is a renderer-only surface and a slot contribution is by
// definition a React element type, so React's own type is the honest one.

export type SlotComponentType<P> = ComponentType<P>;

// --- Lazy slot loader (branded) ------------------------------------------
// Symbol brand prevents arity-sniffing: a zero-arg component and a lazy
// loader are both `() => …`, so the host cannot distinguish them by
// function.length. The brand is non-enumerable to stay invisible to
// JSON.stringify, Object.keys, for…in, and spread.
//
// Authors call `lazySlot(() => import("./Chip"))` to produce a branded
// loader. The host checks `isLazySlot(value)` at mount time.
// `defineJsComponent` will use the same branding mechanism as a third arm.

const LAZY_SLOT_BRAND: unique symbol = Symbol.for("lore.plugin.lazySlot");

// Raw loader shape — what the author's factory returns. The module may
// default-export a branded JsComponent instead of a React component: the host
// adapts either kind, for slots and for page bodies alike.
type LazySlotFactory<P, C extends PluginContract> = () => Promise<{
  default: SlotComponentType<P> | BrandedJsComponent<P, C>;
}>;

// Branded wrapper. The brand property is non-enumerable at runtime but
// present in the type so `provide()` can discriminate at compile time.
//
// C is the contract of a JsComponent the loader resolves, so provide() can
// hold a lazy JsComponent to the plugin's own contract exactly as it does a
// direct one (BrandedJsComponent is invariant in C). A loader resolving a
// React component gives C nothing to infer from; the `any` default keeps
// those accepted by every registrar, as before.
export interface BrandedLazySlot<
  P,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- uninferable for React bodies; see above
  C extends PluginContract = any,
> {
  readonly [LAZY_SLOT_BRAND]: true;
  readonly __loader: LazySlotFactory<P, C>;
}

// Author-facing factory. Wraps a dynamic import in a branded object so
// the host can unambiguously identify it as a lazy loader.
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- same default as BrandedLazySlot
export function lazySlot<P, C extends PluginContract = any>(
  loader: LazySlotFactory<P, C>
): BrandedLazySlot<P, C> {
  if (typeof loader !== "function") {
    throw new TypeError(
      `lazySlot(): expected a loader function, received ${typeof loader}`
    );
  }
  const branded: BrandedLazySlot<P, C> = Object.create(null);
  Object.defineProperty(branded, LAZY_SLOT_BRAND, {
    value: true,
    enumerable: false,
    writable: false,
    configurable: false,
  });
  Object.defineProperty(branded, "__loader", {
    value: loader,
    enumerable: false,
    writable: false,
    configurable: false,
  });
  return branded;
}

// Runtime type guard for the host to check at mount time. Tests only the
// brand — the branders use Object.defineProperty, which works on functions
// as well as objects, so a typeof === "object" gate would make a branded
// function fail its own predicate.
export function isLazySlot(value: unknown): value is BrandedLazySlot<unknown> {
  return (
    value != null &&
    (value as Record<symbol, unknown>)[LAZY_SLOT_BRAND] === true
  );
}

// Legacy type alias — kept for backward compatibility in type-only
// positions but no longer accepted by provide(). A bare async function
// is indistinguishable from a zero-arity component at runtime.
export type SlotLazyLoader<P> = () => Promise<{
  default: SlotComponentType<P>;
}>;

// Options bag for provide(). `mode` defaults to "append" at runtime;
// the type constrains it to the tag's allowedModes.
export interface SlotProvideOptions<T extends SlotTag> {
  readonly mode?: AllowedModesFor<T>;
  readonly order?: number;
}

// --- Page tags (open) ----------------------------------------------------
// Page tags are template-literal `page:<id>` where `<id>` is plugin-chosen.
// Unlike SlotTag (a closed union of host mount points), PageTag is open —
// any string matching the template is valid. The two tag families are
// discriminated by overload resolution in provide().

export type PageTag = `page:${string}`;

// Navigation metadata the host needs to paint a tab before the page body
// loads. Fields mirror PageContribution.nav from the manifest
// path so step B can swap without redesign.
export interface PageNav {
  readonly scope: HostNavScopeName;
  readonly label: string;
  readonly icon: string;
  readonly priority?: number;
  // Render as an alternate view inside the named host tab's switcher.
  readonly contributesTo?: TargetableHostTabId;
  readonly description?: string;
  // Become the target tab's default view instead of the built-in.
  readonly defaultView?: boolean;
}

// Options bag for page contributions via provide(). `nav` carries the
// tab chrome; `keepAlive` is a declaration (host-owned behaviour).
// Modes are meaningless for pages — a page is not composed with a host
// default — so `mode` is deliberately absent.
export interface PageProvideOptions {
  readonly nav: PageNav;
  readonly keepAlive?: boolean;
}
