// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Compile-only type assertions for JsComponent, JsInstance, and
// defineJsComponent. This file is NOT a Vitest test and is never executed:
// `build:check` (tsc --noEmit over src/**, run by `build`) compiling it
// without errors IS the assertion. tsdown excludes `src/**/__tests__/**`, so
// nothing here reaches dist/.

/* eslint-disable @typescript-eslint/no-empty-function */

import { createJsComponent, defineJsComponent } from "../defineJsComponent";
import { definePluginRenderer } from "../renderer/definePluginRenderer";

import type { BrandedJsComponent } from "../defineJsComponent";
import type {
  JsComponent,
  JsComponentContext,
  JsInstance,
} from "../jsComponent";
import type { PluginContract } from "../pluginContract";
import type { RendererRegistrar } from "../renderer/definePluginRenderer";
import type { EmptySlotProps, FileRowSlotProps } from "../slots";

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

// (#1) JsInstance with empty props — update is optional.
const _emptyInstance: JsInstance<EmptySlotProps> = {
  dispose() {},
};
void _emptyInstance;

// (#2) JsInstance with empty props — update can be provided.
const _emptyInstanceWithUpdate: JsInstance<EmptySlotProps> = {
  update(_props: EmptySlotProps) {},
  dispose() {},
};
void _emptyInstanceWithUpdate;

// (#3) JsInstance with non-empty props — update is required.
const _fileRowInstance: JsInstance<FileRowSlotProps> = {
  update(_props: FileRowSlotProps) {},
  dispose() {},
};
void _fileRowInstance;

// (#4) JsComponent factory for empty props compiles.
const _emptyFactory: JsComponent<EmptySlotProps, PluginContract> = (
  _el: HTMLElement,
  _props: EmptySlotProps,
  _ctx: JsComponentContext<PluginContract>
) => ({});
void _emptyFactory;

// (#5) JsComponent factory for row props compiles.
const _fileRowFactory: JsComponent<FileRowSlotProps, PluginContract> = (
  _el: HTMLElement,
  _props: FileRowSlotProps,
  _ctx: JsComponentContext<PluginContract>
) => ({
  update(_props: FileRowSlotProps) {},
});
void _fileRowFactory;

// (#6) defineJsComponent wraps a factory and produces a branded object.
const _branded: BrandedJsComponent<EmptySlotProps, PluginContract> =
  defineJsComponent<EmptySlotProps, PluginContract>(
    (_el, _props, _ctx) => ({})
  );
void _branded;

// (#7) provide() accepts a branded JsComponent on an empty-props tag.
function _provideJsComponentEmpty(reg: RendererRegistrar<TestContract>) {
  const branded = defineJsComponent<EmptySlotProps, TestContract>(
    (_el, _props, _ctx) => ({})
  );
  reg.provide("toolbar.main", branded);
}
void _provideJsComponentEmpty;

// (#8) provide() accepts a branded JsComponent on a row tag.
function _provideJsComponentRow(reg: RendererRegistrar<TestContract>) {
  const branded = defineJsComponent<FileRowSlotProps, TestContract>(
    (_el, _props, _ctx) => ({
      update(_p: FileRowSlotProps) {},
    })
  );
  reg.provide("file-row.actions", branded);
}
void _provideJsComponentRow;

// (#9) provide() via definePluginRenderer — end-to-end positive control.
const _e2eJs = definePluginRenderer<TestContract>(() => ({
  register(reg) {
    reg.provide(
      "sidebar.footer",
      defineJsComponent<EmptySlotProps, TestContract>(
        (_el, _props, _ctx) => ({})
      )
    );
    return undefined;
  },
}));
void _e2eJs;

// (#16) createJsComponent<C>() curried factory — binds contract once.
const jsComponent = createJsComponent<TestContract>();
const _curriedBranded = jsComponent<EmptySlotProps>((_el, _props, ctx) => {
  // ctx.data should be JsComponentData<TestContract> — "theme" autocompletes.
  ctx.data.on("theme", (_v) => {});
  return {};
});
void _curriedBranded;

// (#17) createJsComponent result is accepted by provide().
function _provideCurried(reg: RendererRegistrar<TestContract>) {
  const jsc = createJsComponent<TestContract>();
  reg.provide(
    "toolbar.main",
    jsc<EmptySlotProps>((_el, _props, _ctx) => ({}))
  );
}
void _provideCurried;

// (#10) dispose is optional on JsInstance.
const _noDispose: JsInstance<EmptySlotProps> = {};
void _noDispose;

// =========================================================================
// Negative assertions — each @ts-expect-error must suppress a real error
// =========================================================================

// (#11) JsInstance with non-empty props — omitting update is a compile error.
// @ts-expect-error — update is required when props type has keys (FileRowSlotProps)
const _missingUpdate: JsInstance<FileRowSlotProps> = {
  dispose() {},
};
void _missingUpdate;

// (#12) An unbranded factory is rejected where BrandedJsComponent is expected.
const _unbrandedFactory: JsComponent<EmptySlotProps, PluginContract> = (
  _el,
  _props,
  _ctx
) => ({});
// @ts-expect-error — a bare factory function is not assignable to BrandedJsComponent
const _asBranded: BrandedJsComponent<EmptySlotProps, PluginContract> =
  _unbrandedFactory;
void _asBranded;

// (#13) provide() rejects a branded JsComponent with mismatched props.
function _mismatchedJsProps(reg: RendererRegistrar<TestContract>) {
  const branded = defineJsComponent<{ readonly extra: number }, TestContract>(
    (_el, _props, _ctx) => ({
      update(_p: { readonly extra: number }) {},
    })
  );
  // @ts-expect-error — branded JsComponent props ({ extra: number }) do not match toolbar.main's EmptySlotProps
  reg.provide("toolbar.main", branded);
}
void _mismatchedJsProps;

// (#14) provide() rejects a branded JsComponent with wrong row props.
function _wrongRowJsProps(reg: RendererRegistrar<TestContract>) {
  const branded = defineJsComponent<{ readonly extra: number }, TestContract>(
    (_el, _props, _ctx) => ({
      update(_p: { readonly extra: number }) {},
    })
  );
  // @ts-expect-error — branded JsComponent props ({ extra: number }) do not match file-row.actions's FileRowSlotProps
  reg.provide("file-row.actions", branded);
}
void _wrongRowJsProps;

// (#15) "replace" mode is rejected on a JsComponent contribution too.
function _replaceRejectedOnJs(reg: RendererRegistrar<TestContract>) {
  const branded = defineJsComponent<EmptySlotProps, TestContract>(
    (_el, _props, _ctx) => ({})
  );
  // @ts-expect-error — "replace" is not in toolbar.main's allowedModes
  reg.provide("toolbar.main", branded, { mode: "replace" });
}
void _replaceRejectedOnJs;

// (#18) Omitting the contract from defineJsComponent is a compile error.
// @ts-expect-error — C is required; omitting it silently degrades to no-key suggestions
const _noContract = defineJsComponent<EmptySlotProps>(
  (_el, _props, _ctx) => ({})
);
void _noContract;

// (#19) A JsComponent branded against a different contract is rejected by provide().
interface OtherContract extends PluginContract {
  main: { data: { other: boolean } };
}
function _wrongContract(reg: RendererRegistrar<TestContract>) {
  const branded = defineJsComponent<EmptySlotProps, OtherContract>(
    (_el, _props, _ctx) => ({})
  );
  // @ts-expect-error — branded against OtherContract, not TestContract
  reg.provide("toolbar.main", branded);
}
void _wrongContract;

// (#20) An async factory is a compile error — Promise<JsInstance> has `then`,
// which conflicts with JsInstance's `then?: never` guard.
const _asyncFactory = defineJsComponent<EmptySlotProps, PluginContract>(
  // @ts-expect-error — async factory returns Promise, which has `then` (not assignable to `never`)
  async (_el, _props, _ctx) => ({})
);
void _asyncFactory;
