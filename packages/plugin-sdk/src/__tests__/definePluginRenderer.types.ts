// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Compile-only type assertions for definePluginRenderer and the renderer
// entry contract. This file is NOT a Vitest test and is never executed:
// `build:check` (tsc --noEmit over src/**, run by `build`) compiling it
// without errors IS the assertion. tsdown excludes `src/**/__tests__/**`, so
// nothing here reaches dist/.

/* eslint-disable @typescript-eslint/no-empty-function, @typescript-eslint/no-unused-expressions */

import { isPluginMainEntry } from "../definePlugin";
import {
  definePluginRenderer,
  isPluginRendererEntry,
} from "../renderer/definePluginRenderer";

import type { PluginMainEntry } from "../definePlugin";
import type { PluginContract } from "../pluginContract";
import type { PluginRendererEntry } from "../renderer/definePluginRenderer";

// --- Test contract -------------------------------------------------------

interface TestContract extends PluginContract {
  main: {
    data: {
      counter: number;
      label: string;
    };
    commands: {
      increment: { args: number; result: number };
      reset: { args: void; result: void };
    };
  };
  renderer: {
    data: {
      theme: string;
    };
  };
  events: {
    changed: { value: number };
    cleared: void;
  };
}

// =========================================================================
// Positive controls — must compile cleanly
// =========================================================================

// (#1) Well-formed definePluginRenderer with all three hooks.
const _wellFormed = definePluginRenderer<TestContract>(() => ({
  register(_reg) {
    return undefined;
  },
  activate(_ctx) {},
  deactivate() {},
}));
void _wellFormed;

// (#2) Omitting activate and deactivate compiles — they are optional.
// This is the positive control that catches over-tightening.
const _registerOnly = definePluginRenderer<TestContract>(() => ({
  register(_reg) {
    return undefined;
  },
}));
void _registerOnly;

// (#3) register with explicit `return;` compiles.
const _explicitReturn = definePluginRenderer<TestContract>(() => ({
  register(_reg) {
    return;
  },
}));
void _explicitReturn;

// (#4) activate returning a Promise compiles (async activate is allowed).
const _asyncActivate = definePluginRenderer<TestContract>(() => ({
  register(_reg) {
    return undefined;
  },
  async activate(_ctx) {},
}));
void _asyncActivate;

// (#5) isPluginRendererEntry accepts a definePluginRenderer result.
const _rendererEntry = definePluginRenderer<TestContract>(() => ({
  register(_reg) {
    return undefined;
  },
}));
if (isPluginRendererEntry(_rendererEntry)) {
  const _typed: PluginRendererEntry<never> = _rendererEntry;
  void _typed;
}

// =========================================================================
// Negative assertions — each @ts-expect-error must suppress a real error
// =========================================================================

// (#6) Missing `register` is a compile error.
// @ts-expect-error — register is required; a renderer entry without it is incomplete
const _noRegister: PluginRendererEntry<TestContract> = {
  activate(_ctx) {},
};
void _noRegister;

// (#7) register() returning a Promise is a compile error.
// PluginRendererEntry.register returns `undefined` (not `void`) precisely
// because TS allows `() => void` callbacks to return anything — the caller
// ignores it. `undefined` makes `return Promise.resolve()` a type error,
// enforcing synchronous-ness via the type system.
definePluginRenderer<TestContract>(() => ({
  // @ts-expect-error — register must be synchronous; returning a Promise violates the `undefined` return type
  register(_reg) {
    return Promise.resolve();
  },
}));

// (#8) Brand discrimination between main and renderer entries is a runtime
// concern, not a type-level one: both guards accept `unknown`, and TS
// structural typing makes a full main entry (with all three hooks)
// assignable to PluginRendererEntry (which only requires `register`).
// The runtime brand check is tested in definePluginRenderer.test.ts.

// (#9) A renderer entry (without deactivate) is not assignable to
// PluginMainEntry, which requires deactivate.
const _rendererOnly = definePluginRenderer<TestContract>(() => ({
  register(_reg) {
    return undefined;
  },
}));
// @ts-expect-error — a renderer entry (without deactivate) is not assignable to PluginMainEntry which requires deactivate
const _rendererAsMain: PluginMainEntry<TestContract> = _rendererOnly;
void _rendererAsMain;

// (#10) RendererActivationContext has no `pluginPath`.
definePluginRenderer<TestContract>(() => ({
  register(_reg) {
    return undefined;
  },
  activate(ctx) {
    // @ts-expect-error — renderer context has no pluginPath; filesystem paths are main-process only
    ctx.pluginPath;
  },
}));

// (#11) RendererActivationContext has no `pluginDataPath`.
definePluginRenderer<TestContract>(() => ({
  register(_reg) {
    return undefined;
  },
  activate(ctx) {
    // @ts-expect-error — renderer context has no pluginDataPath; filesystem paths are main-process only
    ctx.pluginDataPath;
  },
}));

// (#12) RendererActivationContext has no `register` (domain registration).
definePluginRenderer<TestContract>(() => ({
  register(_reg) {
    return undefined;
  },
  activate(ctx) {
    // @ts-expect-error — renderer context has no register(); domain registration is main-process only
    ctx.register;
  },
}));

// (#13) isPluginMainEntry and isPluginRendererEntry are distinct guards.
// A value narrowed by one guard is not narrowed by the other.
// (Runtime discrimination is tested in definePluginRenderer.test.ts.)
void isPluginMainEntry;
void isPluginRendererEntry;

// =========================================================================
// Deactivate narrow context assertions
// =========================================================================
// DeactivationContext is deliberately narrow — during teardown,
// ctx.data.expose(), ctx.data.on(), and ctx.events.on() must be compile
// errors, not runtime ones. The renderer context never had ctx.register(),
// so that is not tested here. This does NOT weaken the guarantee — a capability
// deliberately captured in activate() still works at runtime during
// deactivate(); the narrow type just prevents accidental new subscriptions
// in teardown code.

// (#14) deactivate(ctx) — ctx.log.info compiles (positive control).
const _deactivateLogCompiles: PluginRendererEntry<TestContract> = {
  register(_reg) {
    return undefined;
  },
  deactivate(ctx) {
    ctx.log.info("shutting down");
  },
};
void _deactivateLogCompiles;

// (#15) deactivate(ctx) — ctx.data.expose is a compile error.
definePluginRenderer<TestContract>(() => ({
  register(_reg) {
    return undefined;
  },
  deactivate(ctx) {
    // @ts-expect-error — DeactivationContext has no data namespace; teardown must not create new subscriptions
    ctx.data.expose("theme", "dark");
  },
}));

// (#16) deactivate(ctx) — ctx.data.on is a compile error.
definePluginRenderer<TestContract>(() => ({
  register(_reg) {
    return undefined;
  },
  deactivate(ctx) {
    // @ts-expect-error — DeactivationContext has no data namespace
    ctx.data.on("theme", () => {});
  },
}));

// (#17) deactivate(ctx) — ctx.events.on is a compile error.
definePluginRenderer<TestContract>(() => ({
  register(_reg) {
    return undefined;
  },
  deactivate(ctx) {
    // @ts-expect-error — DeactivationContext has no events namespace; teardown must not subscribe to new events
    ctx.events.on("changed", () => {});
  },
}));
