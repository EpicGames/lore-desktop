// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Compile-only type assertions for definePluginMain and the PluginContract
// derivation helpers. This file is NOT a Vitest test and is never executed:
// `build:check` (tsc --noEmit over src/**, run by `build`) compiling it
// without errors IS the assertion. tsdown excludes `src/**/__tests__/**`, so
// the definePluginMain calls below never reach dist/.

/* eslint-disable @typescript-eslint/no-empty-function, @typescript-eslint/no-unused-expressions */

import { definePluginMain } from "../definePlugin";

import type { MainActivationContext, PluginMainEntry } from "../definePlugin";
import type {
  CommandArgs,
  CommandKeys,
  CommandResult,
  EventKeys,
  EventPayload,
  MainDataKeys,
  MainDataValue,
  PluginContract,
  RendererDataKeys,
  RendererDataValue,
} from "../pluginContract";

type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false;
type Expect<T extends true> = T;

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

// --- Minimal contract (no main, renderer, or commands) -------------------

interface MinimalContract extends PluginContract {
  events: {
    ping: void;
  };
}

// =========================================================================
// Positive controls — must compile cleanly
// =========================================================================

// (#5) Well-formed definePluginMain with all three branches populated.
const _wellFormed = definePluginMain<TestContract>(() => ({
  register(_reg) {
    return undefined;
  },
  activate(_ctx) {},
  deactivate() {},
}));
void _wellFormed;

// (#6) register(reg) { reg.activateEagerly(); } compiles.
const _eager = definePluginMain<TestContract>(() => ({
  register(reg) {
    reg.activateEagerly();
    return undefined;
  },
  activate(_ctx) {},
  deactivate() {},
}));
void _eager;

// (#7a) Empty register body compiles.
const _emptyRegister = definePluginMain<TestContract>(() => ({
  register(_reg) {},
  activate(_ctx) {},
  deactivate() {},
}));
void _emptyRegister;

// (#7b) register with explicit `return;` compiles.
// `return;` yields `undefined` at runtime, which satisfies the `undefined`
// return type.
const _explicitReturn = definePluginMain<TestContract>(() => ({
  register(_reg) {
    return;
  },
  activate(_ctx) {},
  deactivate() {},
}));
void _explicitReturn;

// (#8) Derivation helpers resolve to expected types for TestContract.

const _mainDataKey1: MainDataKeys<TestContract> = "counter";
void _mainDataKey1;
const _mainDataKey2: MainDataKeys<TestContract> = "label";
void _mainDataKey2;

const _rendererDataKey: RendererDataKeys<TestContract> = "theme";
void _rendererDataKey;

const _eventKey1: EventKeys<TestContract> = "changed";
void _eventKey1;
const _eventKey2: EventKeys<TestContract> = "cleared";
void _eventKey2;

const _commandKey1: CommandKeys<TestContract> = "increment";
void _commandKey1;
const _commandKey2: CommandKeys<TestContract> = "reset";
void _commandKey2;

// Exact equality, so a helper degenerating to unknown or any fails too —
// assigning a literal to the helper only catches a collapse to never.
type _MainDataVal = Expect<
  Equal<MainDataValue<TestContract, "counter">, number>
>;
type _RendererDataVal = Expect<
  Equal<RendererDataValue<TestContract, "theme">, string>
>;
type _EventPayload = Expect<
  Equal<EventPayload<TestContract, "changed">, { value: number }>
>;
type _CmdArgs = Expect<Equal<CommandArgs<TestContract, "increment">, number>>;
type _CmdResult = Expect<
  Equal<CommandResult<TestContract, "increment">, number>
>;

// Derivation helpers reject keys NOT in the contract.
// @ts-expect-error — "bogus" is not a main.data key
const _badMainDataKey: MainDataKeys<TestContract> = "bogus";
void _badMainDataKey;

// @ts-expect-error — "bogus" is not a renderer.data key
const _badRendererDataKey: RendererDataKeys<TestContract> = "bogus";
void _badRendererDataKey;

// @ts-expect-error — "bogus" is not an event key
const _badEventKey: EventKeys<TestContract> = "bogus";
void _badEventKey;

// @ts-expect-error — "bogus" is not a command key
const _badCommandKey: CommandKeys<TestContract> = "bogus";
void _badCommandKey;

// (#9) Minimal contract: branches collapse to `never`. The helper is the
// source, not the target: never is assignable to everything, so the reverse
// direction passes even if the helper degenerates to string or any.
const _minMainKeys: never = undefined as MainDataKeys<MinimalContract>;
void _minMainKeys;
const _minRendererKeys: never = undefined as RendererDataKeys<MinimalContract>;
void _minRendererKeys;
const _minCommandKeys: never = undefined as CommandKeys<MinimalContract>;
void _minCommandKeys;

// Minimal contract still type-checks with definePluginMain.
const _minimal = definePluginMain<MinimalContract>(() => ({
  register(_reg) {
    return undefined;
  },
  activate(_ctx) {},
  deactivate() {},
}));
void _minimal;

// =========================================================================
// Negative assertions — each @ts-expect-error must suppress a real error
// =========================================================================

// (#1a) MainRegistrar does not expose `data`.
definePluginMain<TestContract>(() => ({
  register(reg) {
    // @ts-expect-error — registrar has no `data` namespace; register() is declaration-only
    reg.data;
    return undefined;
  },
  activate(_ctx) {},
  deactivate() {},
}));

// (#1b) MainRegistrar does not expose `events`.
definePluginMain<TestContract>(() => ({
  register(reg) {
    // @ts-expect-error — registrar has no `events` namespace; register() is declaration-only
    reg.events;
    return undefined;
  },
  activate(_ctx) {},
  deactivate() {},
}));

// (#1c) MainRegistrar does not expose `commands`.
definePluginMain<TestContract>(() => ({
  register(reg) {
    // @ts-expect-error — registrar has no `commands` namespace; register() is declaration-only
    reg.commands;
    return undefined;
  },
  activate(_ctx) {},
  deactivate() {},
}));

// (#1d) MainRegistrar exposes `log` for diagnostics during register().
definePluginMain<TestContract>(() => ({
  register(reg) {
    reg.log.info("registering");
    return undefined;
  },
  activate(_ctx) {},
  deactivate() {},
}));

// (#2) Missing `deactivate` is a compile error.
// @ts-expect-error — deactivate is required; the two-phase entry mandates explicit cleanup
const _noDeactivate: PluginMainEntry<TestContract> = {
  register(_reg) {
    return undefined;
  },
  activate(_ctx) {},
};
void _noDeactivate;

// (#3) register() returning a Promise is a compile error.
// PluginMainEntry.register returns `undefined` (not `void`) precisely
// because TS allows `() => void` callbacks to return anything — the caller
// ignores it. `undefined` makes `return Promise.resolve()` a type error,
// enforcing synchronous-ness via the type system.
definePluginMain<TestContract>(() => ({
  // @ts-expect-error — register must be synchronous; returning a Promise violates the `undefined` return type
  register(_reg) {
    return Promise.resolve();
  },
  activate(_ctx) {},
  deactivate() {},
}));

// (#3b) Zero-arg deactivate() is backward compatible — TS allows a zero-arg
// function to satisfy a one-arg function type (the parameter is simply ignored).
const _zeroArgDeactivate: PluginMainEntry<TestContract> = {
  register(_reg) {
    return undefined;
  },
  activate(_ctx) {},
  deactivate() {},
};
void _zeroArgDeactivate;

// (#3c) deactivate(ctx) with the full context parameter compiles.
const _ctxDeactivate: PluginMainEntry<TestContract> = {
  register(_reg) {
    return undefined;
  },
  activate(_ctx) {},
  deactivate(ctx) {
    ctx.log.info("shutting down");
  },
};
void _ctxDeactivate;

// (#4) MainActivationContext has no `subscriptions`.
function _noSubscriptions(ctx: MainActivationContext<TestContract>) {
  // @ts-expect-error — new-shape context has no subscriptions; cleanup is via deactivate()
  ctx.subscriptions;
}
void _noSubscriptions;

// =========================================================================
// Deactivate narrow context assertions
// =========================================================================
// DeactivationContext is deliberately narrow — during teardown,
// ctx.data.expose(), ctx.data.on(), ctx.events.on(), and ctx.register()
// must be compile errors, not runtime ones. This does NOT weaken the guarantee —
// a capability deliberately captured in activate() still works at runtime
// during deactivate(); the narrow type just prevents accidental new
// subscriptions in teardown code.

// (#10) deactivate(ctx) — ctx.log.info compiles (positive control).
const _deactivateLogCompiles: PluginMainEntry<TestContract> = {
  register(_reg) {
    return undefined;
  },
  activate(_ctx) {},
  deactivate(ctx) {
    ctx.log.info("shutting down");
  },
};
void _deactivateLogCompiles;

// (#11) deactivate(ctx) — ctx.data is a compile error.
definePluginMain<TestContract>(() => ({
  register(_reg) {
    return undefined;
  },
  activate(_ctx) {},
  deactivate(ctx) {
    // @ts-expect-error — DeactivationContext has no data namespace; teardown must not create new subscriptions
    ctx.data.expose("counter", 0);
  },
}));

// (#12) deactivate(ctx) — ctx.data.on is a compile error.
definePluginMain<TestContract>(() => ({
  register(_reg) {
    return undefined;
  },
  activate(_ctx) {},
  deactivate(ctx) {
    // @ts-expect-error — DeactivationContext has no data namespace
    ctx.data.on("counter", () => {});
  },
}));

// (#13) deactivate(ctx) — ctx.events.on is a compile error.
definePluginMain<TestContract>(() => ({
  register(_reg) {
    return undefined;
  },
  activate(_ctx) {},
  deactivate(ctx) {
    // @ts-expect-error — DeactivationContext has no events namespace; teardown must not subscribe to new events
    ctx.events.on("changed", () => {});
  },
}));

// (#14) deactivate(ctx) — ctx.register is a compile error.
definePluginMain<TestContract>(() => ({
  register(_reg) {
    return undefined;
  },
  activate(_ctx) {},
  deactivate(ctx) {
    // @ts-expect-error — DeactivationContext has no register(); domain registration is an activate-phase concern
    ctx.register({});
  },
}));
