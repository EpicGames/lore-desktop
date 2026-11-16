// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Compile-only type assertions for the slot type surface: HostSlotPropsMap,
// SlotMode, provide(), and per-tag allowedModes. This file is NOT a Vitest
// test and is never executed: `build:check` (tsc --noEmit over src/**, run by
// `build`) compiling it without errors IS the assertion. tsdown excludes
// `src/**/__tests__/**`, so nothing here reaches dist/.

import { Component, forwardRef, lazy, memo } from "react";

import { defineJsComponent } from "../defineJsComponent";
import { definePluginRenderer } from "../renderer/definePluginRenderer";
import { lazySlot } from "../slots";

import type { PluginContract } from "../pluginContract";
import type { RendererRegistrar } from "../renderer/definePluginRenderer";
import type {
  AllowedModesFor,
  BranchRowSlotProps,
  EmptySlotProps,
  FileRowSlotProps,
  RevisionRowSlotProps,
  SlotComponentType,
  SlotLazyLoader,
  SlotMode,
  SlotSerializable,
  SlotTag,
} from "../slots";
import type { ContributionKind } from "../types";

// --- Test contract -------------------------------------------------------

interface TestContract extends PluginContract {
  renderer: {
    data: {
      theme: string;
    };
  };
}

// =========================================================================
// Positive controls — must compile cleanly
// =========================================================================

// (#1) SlotTag resolves to the five chrome tags.
const _tag1: SlotTag = "toolbar.main";
void _tag1;
const _tag2: SlotTag = "toolbar.right";
void _tag2;
const _tag3: SlotTag = "content.header";
void _tag3;
const _tag4: SlotTag = "sidebar.header";
void _tag4;
const _tag5: SlotTag = "sidebar.footer";
void _tag5;

// (#2) SlotMode includes all three composition modes.
const _append: SlotMode = "append";
void _append;
const _prepend: SlotMode = "prepend";
void _prepend;
const _replace: SlotMode = "replace";
void _replace;

// (#3) AllowedModesFor chrome tags resolves to "append" | "prepend".
const _allowedAppend: AllowedModesFor<"toolbar.main"> = "append";
void _allowedAppend;
const _allowedPrepend: AllowedModesFor<"toolbar.main"> = "prepend";
void _allowedPrepend;

// (#4) ContributionKind is a real union with both arms.
const _pageKind: ContributionKind = "page";
void _pageKind;
const _slotKind: ContributionKind = "slot";
void _slotKind;

// (#5) provide() with an empty-props tag and a matching component compiles.
function _provideEmptyProps(reg: RendererRegistrar<TestContract>) {
  const EmptyComponent: SlotComponentType<EmptySlotProps> = () => null;
  reg.provide("toolbar.main", EmptyComponent);
}
void _provideEmptyProps;

// (#6) provide() with content.header (empty props) and a matching component compiles.
function _provideWithContentHeader(reg: RendererRegistrar<TestContract>) {
  const HeaderComponent: SlotComponentType<EmptySlotProps> = () => null;
  reg.provide("content.header", HeaderComponent);
}
void _provideWithContentHeader;

// (#7) provide() with a branded lazy loader compiles.
function _provideLazy(reg: RendererRegistrar<TestContract>) {
  const branded = lazySlot(() =>
    Promise.resolve({
      default: (() => null) as SlotComponentType<EmptySlotProps>,
    })
  );
  reg.provide("toolbar.main", branded);
}
void _provideLazy;

// (#8) provide() with opts.mode within allowedModes compiles.
function _provideWithMode(reg: RendererRegistrar<TestContract>) {
  const Component: SlotComponentType<EmptySlotProps> = () => null;
  reg.provide("toolbar.main", Component, { mode: "append" });
  reg.provide("toolbar.main", Component, { mode: "prepend" });
}
void _provideWithMode;

// (#9) provide() with opts.order compiles.
function _provideWithOrder(reg: RendererRegistrar<TestContract>) {
  const Component: SlotComponentType<EmptySlotProps> = () => null;
  reg.provide("toolbar.main", Component, { order: 10 });
}
void _provideWithOrder;

// (#10) provide() returns a Disposable.
function _provideReturnsDisposable(reg: RendererRegistrar<TestContract>) {
  const Component: SlotComponentType<EmptySlotProps> = () => null;
  const disposable = reg.provide("toolbar.main", Component);
  disposable.dispose();
}
void _provideReturnsDisposable;

// (#11) provide() with content.header branded lazy loader and empty props compiles.
function _provideLazyContentHeader(reg: RendererRegistrar<TestContract>) {
  const branded = lazySlot(() =>
    Promise.resolve({
      default: (() => null) as SlotComponentType<EmptySlotProps>,
    })
  );
  reg.provide("content.header", branded);
}
void _provideLazyContentHeader;

// =========================================================================
// Negative assertions — each @ts-expect-error must suppress a real error
// =========================================================================

// (#12) Unknown tag is rejected (fact: unknown tag rejected).
function _unknownTag(reg: RendererRegistrar<TestContract>) {
  const Component: SlotComponentType<EmptySlotProps> = () => null;
  // @ts-expect-error — "bogus.tag" is not a known SlotTag
  reg.provide("bogus.tag", Component);
}
void _unknownTag;

// (#13) Mismatched props are rejected.
// All chrome tags currently have EmptySlotProps, so the mismatch test uses
// a component that *requires* props the host won't supply. When row-level
// tags (file-row.actions, branch-row.actions) land with real per-item
// props, add a symmetric test there: empty-props component vs non-empty tag.
function _mismatchedProps(reg: RendererRegistrar<TestContract>) {
  const WrongComponent: SlotComponentType<{ readonly foo: string }> = (
    _props
  ) => null;
  // @ts-expect-error — component requires { foo: string } but toolbar.main supplies EmptySlotProps
  reg.provide("toolbar.main", WrongComponent);
}
void _mismatchedProps;

// (#14) A mode outside allowedModes is rejected.
// No chrome tag currently allows "replace".
function _disallowedMode(reg: RendererRegistrar<TestContract>) {
  const Component: SlotComponentType<EmptySlotProps> = () => null;
  // @ts-expect-error — "replace" is not in toolbar.main's allowedModes
  reg.provide("toolbar.main", Component, { mode: "replace" });
}
void _disallowedMode;

// (#15) "replace" is also rejected on other tags.
function _disallowedModeOtherTag(reg: RendererRegistrar<TestContract>) {
  const Component: SlotComponentType<EmptySlotProps> = () => null;
  // @ts-expect-error — "replace" is not in content.header's allowedModes
  reg.provide("content.header", Component, { mode: "replace" });
}
void _disallowedModeOtherTag;

// (#16) An entirely bogus mode string is rejected.
function _bogusMode(reg: RendererRegistrar<TestContract>) {
  const Component: SlotComponentType<EmptySlotProps> = () => null;
  // @ts-expect-error — "bogus" is not a valid SlotMode
  reg.provide("toolbar.main", Component, { mode: "bogus" });
}
void _bogusMode;

// (#17) AllowedModesFor rejects "replace" at the type level.
// @ts-expect-error — "replace" is not in toolbar.main's allowedModes tuple
const _badAllowed: AllowedModesFor<"toolbar.main"> = "replace";
void _badAllowed;

// (#18) provide() via definePluginRenderer — end-to-end positive control.
const _e2e = definePluginRenderer<TestContract>(() => ({
  register(reg) {
    const Component: SlotComponentType<EmptySlotProps> = () => null;
    reg.provide("toolbar.main", Component, { mode: "append" });
    return undefined;
  },
}));
void _e2e;

// (#19) A bare async function (SlotLazyLoader) is rejected by
// ComponentType<P>. The old structural stand-in `(props: P) => unknown`
// admitted it; the switch to React's own ComponentType closes the
// ambiguity at the type level — only branded loaders are accepted.
function _unbrandedLoaderRejected(reg: RendererRegistrar<TestContract>) {
  const bareLoader: SlotLazyLoader<EmptySlotProps> = () =>
    Promise.resolve({ default: () => null });
  // @ts-expect-error — bare async function is not a ComponentType, BrandedLazySlot, or BrandedJsComponent
  reg.provide("toolbar.main", bareLoader);
}
void _unbrandedLoaderRejected;

// (#20) A branded lazy loader with mismatched props is rejected.
// The loader wraps a component requiring { foo: string } but toolbar.main
// supplies EmptySlotProps — the branded loader's type parameter propagates
// the mismatch.
function _brandedLoaderWrongProps(reg: RendererRegistrar<TestContract>) {
  const branded = lazySlot(() =>
    Promise.resolve({
      default: ((_p: { readonly foo: string }) => null) as SlotComponentType<{
        readonly foo: string;
      }>,
    })
  );
  // @ts-expect-error — branded loader props ({ foo: string }) do not match toolbar.main's EmptySlotProps
  reg.provide("toolbar.main", branded);
}
void _brandedLoaderWrongProps;

// (#21) provide() via definePluginRenderer with lazySlot — end-to-end positive control.
const _e2eLazy = definePluginRenderer<TestContract>(() => ({
  register(reg) {
    reg.provide(
      "toolbar.main",
      lazySlot(() =>
        Promise.resolve({
          default: (() => null) as SlotComponentType<EmptySlotProps>,
        })
      )
    );
    return undefined;
  },
}));
void _e2eLazy;

// (#22) A zero-arity component on an empty-props tag compiles as a component.
// This is the positive control for the regression: before the fix, a
// zero-arity function was misdetected as a loader.
function _zeroArityComponent(reg: RendererRegistrar<TestContract>) {
  const Chip: SlotComponentType<EmptySlotProps> = () => null;
  reg.provide("toolbar.right", Chip);
}
void _zeroArityComponent;

// =========================================================================
// Row-level tag assertions
// =========================================================================

// (#23) SlotTag includes the three row-level tags.
const _tagFileRow: SlotTag = "file-row.actions";
void _tagFileRow;
const _tagBranchRow: SlotTag = "branch-row.actions";
void _tagBranchRow;
const _tagRevisionRow: SlotTag = "revision-row.actions";
void _tagRevisionRow;

// (#24) provide() with a row tag and a matching-props component compiles.
function _provideFileRow(reg: RendererRegistrar<TestContract>) {
  const FileAction: SlotComponentType<FileRowSlotProps> = (_props) => null;
  reg.provide("file-row.actions", FileAction);
}
void _provideFileRow;

function _provideBranchRow(reg: RendererRegistrar<TestContract>) {
  const BranchAction: SlotComponentType<BranchRowSlotProps> = (_props) => null;
  reg.provide("branch-row.actions", BranchAction);
}
void _provideBranchRow;

function _provideRevisionRow(reg: RendererRegistrar<TestContract>) {
  const RevAction: SlotComponentType<RevisionRowSlotProps> = (_props) => null;
  reg.provide("revision-row.actions", RevAction);
}
void _provideRevisionRow;

// (#25) AllowedModesFor row tags resolves to "append" | "prepend" (no replace).
const _rowAllowedAppend: AllowedModesFor<"file-row.actions"> = "append";
void _rowAllowedAppend;
const _rowAllowedPrepend: AllowedModesFor<"branch-row.actions"> = "prepend";
void _rowAllowedPrepend;

// (#26) Symmetric case — contravariant direction:
// A component with NO props (EmptySlotProps / zero-arity) provided to a tag
// that SUPPLIES props should be ACCEPTED. Function parameter contravariance
// means a function that ignores its argument is assignable to one that
// receives it. This is the "component may ignore props" direction.
function _emptyComponentOnPropsTag(reg: RendererRegistrar<TestContract>) {
  const IgnoresProps: SlotComponentType<EmptySlotProps> = () => null;
  // Compiles: (props: FileRowSlotProps) => unknown is satisfied by
  // (props: EmptySlotProps) => unknown because EmptySlotProps (empty object)
  // is a supertype of FileRowSlotProps — contravariance accepts it.
  reg.provide("file-row.actions", IgnoresProps);
}
void _emptyComponentOnPropsTag;

// Same for branch and revision tags.
function _emptyComponentOnBranchTag(reg: RendererRegistrar<TestContract>) {
  const IgnoresProps: SlotComponentType<EmptySlotProps> = () => null;
  reg.provide("branch-row.actions", IgnoresProps);
}
void _emptyComponentOnBranchTag;

function _emptyComponentOnRevisionTag(reg: RendererRegistrar<TestContract>) {
  const IgnoresProps: SlotComponentType<EmptySlotProps> = () => null;
  reg.provide("revision-row.actions", IgnoresProps);
}
void _emptyComponentOnRevisionTag;

// (#27) Symmetric case — covariant rejection direction:
// A component REQUIRING props not in the tag's type must be REJECTED.
// This is the "component demands more than the host supplies" direction.
function _wrongPropsOnFileRow(reg: RendererRegistrar<TestContract>) {
  const NeedsExtra: SlotComponentType<{ readonly extra: number }> = (_props) =>
    null;
  // @ts-expect-error — component requires { extra: number } but file-row.actions supplies FileRowSlotProps
  reg.provide("file-row.actions", NeedsExtra);
}
void _wrongPropsOnFileRow;

function _wrongPropsOnBranchRow(reg: RendererRegistrar<TestContract>) {
  const NeedsExtra: SlotComponentType<{ readonly extra: number }> = (_props) =>
    null;
  // @ts-expect-error — component requires { extra: number } but branch-row.actions supplies BranchRowSlotProps
  reg.provide("branch-row.actions", NeedsExtra);
}
void _wrongPropsOnBranchRow;

function _wrongPropsOnRevisionRow(reg: RendererRegistrar<TestContract>) {
  const NeedsExtra: SlotComponentType<{ readonly extra: number }> = (_props) =>
    null;
  // @ts-expect-error — component requires { extra: number } but revision-row.actions supplies RevisionRowSlotProps
  reg.provide("revision-row.actions", NeedsExtra);
}
void _wrongPropsOnRevisionRow;

// (#28) Row tags reject "replace" mode — plugins must not delete host actions.
function _replaceRejectedOnFileRow(reg: RendererRegistrar<TestContract>) {
  const Component: SlotComponentType<FileRowSlotProps> = (_props) => null;
  // @ts-expect-error — "replace" is not in file-row.actions's allowedModes
  reg.provide("file-row.actions", Component, { mode: "replace" });
}
void _replaceRejectedOnFileRow;

function _replaceRejectedOnBranchRow(reg: RendererRegistrar<TestContract>) {
  const Component: SlotComponentType<BranchRowSlotProps> = (_props) => null;
  // @ts-expect-error — "replace" is not in branch-row.actions's allowedModes
  reg.provide("branch-row.actions", Component, { mode: "replace" });
}
void _replaceRejectedOnBranchRow;

function _replaceRejectedOnRevisionRow(reg: RendererRegistrar<TestContract>) {
  const Component: SlotComponentType<RevisionRowSlotProps> = (_props) => null;
  // @ts-expect-error — "replace" is not in revision-row.actions's allowedModes
  reg.provide("revision-row.actions", Component, { mode: "replace" });
}
void _replaceRejectedOnRevisionRow;

// (#29) provide() with a branded lazy loader on a row tag compiles.
function _lazyOnRowTag(reg: RendererRegistrar<TestContract>) {
  const branded = lazySlot(() =>
    Promise.resolve({
      default: ((_p: FileRowSlotProps) =>
        null) as SlotComponentType<FileRowSlotProps>,
    })
  );
  reg.provide("file-row.actions", branded);
}
void _lazyOnRowTag;

// (#44) A lazy loader may resolve a branded JsComponent as well as a React
// component — the host adapts either kind at mount time.
function _lazyJsComponentOnChromeTag(reg: RendererRegistrar<TestContract>) {
  const branded = lazySlot(() =>
    Promise.resolve({
      default: defineJsComponent<EmptySlotProps, TestContract>(
        (_el, _props, _ctx) => ({})
      ),
    })
  );
  reg.provide("toolbar.main", branded);
}
void _lazyJsComponentOnChromeTag;

// (#45) Same on a row tag, where the resolved JsComponent carries real props.
function _lazyJsComponentOnRowTag(reg: RendererRegistrar<TestContract>) {
  const branded = lazySlot(() =>
    Promise.resolve({
      default: defineJsComponent<FileRowSlotProps, TestContract>(
        (_el, _props, _ctx) => ({
          // eslint-disable-next-line @typescript-eslint/no-empty-function
          update(_p: FileRowSlotProps) {},
        })
      ),
    })
  );
  reg.provide("file-row.actions", branded);
}
void _lazyJsComponentOnRowTag;

// (#46) A lazy loader resolving a JsComponent with mismatched props is still
// rejected — the new arm widens what a module may export, not the props check.
function _lazyJsComponentWrongProps(reg: RendererRegistrar<TestContract>) {
  const branded = lazySlot(() =>
    Promise.resolve({
      default: defineJsComponent<{ readonly extra: number }, TestContract>(
        (_el, _props, _ctx) => ({
          // eslint-disable-next-line @typescript-eslint/no-empty-function
          update(_p: { readonly extra: number }) {},
        })
      ),
    })
  );
  // @ts-expect-error — resolved JsComponent props ({ extra: number }) do not match toolbar.main's EmptySlotProps
  reg.provide("toolbar.main", branded);
}
void _lazyJsComponentWrongProps;

// (#47) A lazy loader resolving a JsComponent branded against a different
// contract is rejected, same as a direct JsComponent (jsComponent.types.ts #19).
interface LazyOtherContract extends PluginContract {
  main: { data: { other: boolean } };
}
function _lazyJsComponentWrongContract(reg: RendererRegistrar<TestContract>) {
  const branded = lazySlot(() =>
    Promise.resolve({
      default: defineJsComponent<EmptySlotProps, LazyOtherContract>(
        (_el, _props, _ctx) => ({})
      ),
    })
  );
  // @ts-expect-error — lazily resolved JsComponent is branded against LazyOtherContract
  reg.provide("toolbar.main", branded);
}
void _lazyJsComponentWrongContract;

// =========================================================================
// Exotic component assertions
// =========================================================================
// memo(), forwardRef(), and lazy() return OBJECTS at runtime while declaring
// a call signature, so they always type-checked under the old structural
// stand-in. The bug was that the host then rejected them at runtime with a
// `typeof === "function"` gate. These tests pin the type half; the render
// half is pinned by the renderer host tests.

const Chip: SlotComponentType<EmptySlotProps> = () => null;
const BranchAction: SlotComponentType<BranchRowSlotProps> = (_props) => null;

// (#30) memo() component accepted on a chrome tag.
function _memoOnChromeTag(reg: RendererRegistrar<TestContract>) {
  reg.provide("toolbar.right", memo(Chip));
}
void _memoOnChromeTag;

// (#31) forwardRef() component accepted on a chrome tag.
function _forwardRefOnChromeTag(reg: RendererRegistrar<TestContract>) {
  reg.provide(
    "toolbar.right",
    forwardRef<HTMLDivElement, EmptySlotProps>((_p, _ref) => null)
  );
}
void _forwardRefOnChromeTag;

// (#32) lazy() component accepted on a chrome tag.
function _lazyOnChromeTag(reg: RendererRegistrar<TestContract>) {
  reg.provide(
    "toolbar.right",
    lazy(async () => ({ default: Chip }))
  );
}
void _lazyOnChromeTag;

// (#33) memo() component accepted on a row tag with real props.
function _memoOnRowTag(reg: RendererRegistrar<TestContract>) {
  reg.provide("branch-row.actions", memo(BranchAction));
}
void _memoOnRowTag;

// (#34) Class component accepted on a chrome tag. ComponentType includes
// ComponentClass — the old call-signature stand-in excluded it, so this is
// a genuine widening worth locking in.
class ChipClass extends Component<EmptySlotProps> {
  render() {
    return null;
  }
}
function _classComponentOnChromeTag(reg: RendererRegistrar<TestContract>) {
  reg.provide("toolbar.right", ChipClass);
}
void _classComponentOnChromeTag;

// (#35) memo() of a component with wrong props is still rejected.
function _memoWrongPropsRejected(reg: RendererRegistrar<TestContract>) {
  const WrongComponent: SlotComponentType<{ readonly foo: string }> = (
    _props
  ) => null;
  // @ts-expect-error — memo(WrongComponent) still carries { foo: string } props, which toolbar.right does not supply
  reg.provide("toolbar.right", memo(WrongComponent));
}
void _memoWrongPropsRejected;

// =========================================================================
// SlotSerializable assertions
// =========================================================================
// SlotSerializable constrains slot props to JSON-value-shaped data (plus
// undefined for optional props). These tests verify the type accepts all
// legitimate shapes and rejects non-serializable ones.

// --- Positive controls: serializable primitives and structures ------------

// (#36) Primitives satisfy SlotSerializable.
const _serString: SlotSerializable = "hello";
void _serString;
const _serNumber: SlotSerializable = 42;
void _serNumber;
const _serBoolean: SlotSerializable = true;
void _serBoolean;
const _serNull: SlotSerializable = null;
void _serNull;
const _serUndefined: SlotSerializable = undefined;
void _serUndefined;

// (#37) Nested object satisfies SlotSerializable.
const _serNested: SlotSerializable = {
  a: "x",
  b: { c: 1, d: false, e: null },
} as const;
void _serNested;

// (#38) Readonly array satisfies SlotSerializable.
const _serArray: SlotSerializable = ["a", "b", "c"] as const;
void _serArray;

// (#39) Array of objects satisfies SlotSerializable.
const _serArrayOfObjects: SlotSerializable = [
  { name: "a", value: 1 },
  { name: "b", value: 2 },
] as const;
void _serArrayOfObjects;

// --- Negative controls: non-serializable types ----------------------------

// (#40) A props interface with a callback is rejected — this is the
// motivating case for the entire constraint.
interface CallbackProps {
  readonly label: string;
  readonly onSelect: () => void;
}
// @ts-expect-error — CallbackProps contains a function; not assignable to SlotSerializable
const _serCallback: SlotSerializable = null! as CallbackProps;
void _serCallback;

// (#41) Date is rejected (not in the JSON-safe intersection).
// @ts-expect-error — Date is not serializable (has methods)
const _serDate: SlotSerializable = null! as Date;
void _serDate;

// (#42) Map is rejected.
// @ts-expect-error — Map is not serializable
const _serMap: SlotSerializable = null! as Map<string, string>;
void _serMap;

// (#43) ComponentType (React) is rejected — slot props must not contain
// component references.
// @ts-expect-error — ComponentType is a function type, not serializable
const _serComponentType: SlotSerializable = null! as ComponentType;
void _serComponentType;

// --- All eight existing tags satisfy the constraint ----------------------

// Deliberately NOT asserted here. `IsSerializable` is not exported, so any
// all-tags check in this file would have to re-declare it — and would then
// pin its own copy rather than the gate. Weakening the real checker in
// slots.ts would leave such a test green, which is worse than no test.
// The all-tags gate is `_SlotPropsAreSerializable` (slots.ts:128), compiled
// by the same `tsc -p` as this file, so it fails the SDK build directly.
// The controls above are still meaningful because they exercise the exported
// `SlotSerializable` itself, not a reimplementation of it.
