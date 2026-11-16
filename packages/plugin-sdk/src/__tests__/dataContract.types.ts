// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Compile-only type assertions for contract-typed data overloads on
// MainDataNamespace, RendererDataNamespace, and JsComponentData.
// Verifies that own keys autocomplete, value types infer in callbacks
// without annotation, absent keys are rejected, expose stays one-sided,
// and registrars remain I/O-free.

/* eslint-disable @typescript-eslint/no-empty-function, @typescript-eslint/no-unused-expressions */

import { definePluginMain } from "../definePlugin";
import { definePluginRenderer } from "../renderer/definePluginRenderer";

import type { MainActivationContext } from "../definePlugin";
import type {
  JsComponent,
  JsComponentContext,
  JsComponentData,
} from "../jsComponent";
import type { PluginContract } from "../pluginContract";
import type { RendererActivationContext } from "../renderer/definePluginRenderer";
import type { EmptySlotProps } from "../slots";

// --- Test contract -------------------------------------------------------

interface TestContract extends PluginContract {
  main: {
    data: {
      counter: number;
      label: string;
    };
    commands: {
      increment: { args: number; result: number };
    };
  };
  renderer: {
    data: {
      theme: string;
    };
  };
  events: {
    changed: { value: number };
  };
}

// =========================================================================
// Job 1 — contract-typed get/on overloads
// =========================================================================

// (#1) Main entry: own main.data key infers in get().
function _mainGet(ctx: MainActivationContext<TestContract>) {
  const p = ctx.data.get("counter");
  // p is Promise<number | string> (AllDataValue union), but the key "counter"
  // resolves to number via MainDataValue. Verify it compiles:
  void p;
}
void _mainGet;

// (#2) Main entry: own renderer.data key is readable (cross-process).
function _mainGetCross(ctx: MainActivationContext<TestContract>) {
  const p = ctx.data.get("theme");
  void p;
}
void _mainGetCross;

// (#3) Main entry: callback param infers without annotation.
function _mainOn(ctx: MainActivationContext<TestContract>) {
  ctx.data.on("counter", (v) => {
    // v is number | string (AllDataValue<TestContract, "counter">).
    // The key point: v is NOT `unknown` — it infers from the contract.
    const _check: number | string = v;
    void _check;
  });
}
void _mainOn;

// (#4) Renderer entry: own renderer.data key infers in get().
function _rendererGet(ctx: RendererActivationContext<TestContract>) {
  const p = ctx.data.get("theme");
  void p;
}
void _rendererGet;

// (#5) Renderer entry: own main.data key is readable (cross-process).
function _rendererGetCross(ctx: RendererActivationContext<TestContract>) {
  const p = ctx.data.get("counter");
  void p;
}
void _rendererGetCross;

// (#6) Renderer entry: callback param infers without annotation.
function _rendererOn(ctx: RendererActivationContext<TestContract>) {
  ctx.data.on("theme", (v) => {
    const _check: number | string = v;
    void _check;
  });
}
void _rendererOn;

// (#7) JsComponent: contract-typed data.get and data.on.
function _jsComponentData(ctx: JsComponentContext<TestContract>): void {
  const val = ctx.data.get("counter");
  // val is Promise<number | string> (AllDataValue wrapped in Promise).
  void val;

  ctx.data.on("theme", (v) => {
    const _check: number | string = v;
    void _check;
  });

  // (#7b) JsComponent: host-key data.get returns a Promise.
  const hostVal = ctx.data.get("repository.branchCount");
  // hostVal is Promise<number>.
  void hostVal;

  // (#7c) JsComponent: host-key data.on works.
  ctx.data.on("repository.branchCount", (v) => {
    const _check: number = v;
    void _check;
  });

  // (#7d) JsComponent: parameterized host-key data.get requires args.
  const paramVal = ctx.data.get("repository.revisions", { branchId: "main" });
  void paramVal;
}
void _jsComponentData;

// (#8) Expose stays one-sided: main entry can only expose main.data keys.
function _mainExpose(ctx: MainActivationContext<TestContract>) {
  ctx.data.expose("counter", 42);
  ctx.data.expose("label", "hello");
  // @ts-expect-error — "theme" is a renderer.data key, not exposable from main
  ctx.data.expose("theme", "dark");
}
void _mainExpose;

// (#9) Expose stays one-sided: renderer entry can only expose renderer.data keys.
function _rendererExpose(ctx: RendererActivationContext<TestContract>) {
  ctx.data.expose("theme", "dark");
  // @ts-expect-error — "counter" is a main.data key, not exposable from renderer
  ctx.data.expose("counter", 42);
}
void _rendererExpose;

// (#9b) A contract with no renderer section exposes nothing from the
// renderer: an undeclared key and the main side's own key are both rejected.
// Values are `never` so the key is the only thing that can fail: a real value
// would also mismatch the never value type and mask a widened key.
interface NoRendererContract extends PluginContract {
  main: {
    data: {
      crs: { id: string };
    };
  };
}

definePluginRenderer<NoRendererContract>(() => ({
  register() {},
  activate(ctx) {
    // @ts-expect-error — no renderer.data section, so no key is exposable
    ctx.data.expose("items", undefined as never);
    // @ts-expect-error — "crs" is a main.data key, not exposable from renderer
    ctx.data.expose("crs", undefined as never);
  },
}));

// Contract type argument omitted: C defaults to PluginContract, whose
// sections are optional, so expose is still closed.
definePluginRenderer(() => ({
  register() {},
  activate(ctx) {
    // @ts-expect-error — no contract, so no key is exposable
    ctx.data.expose("items", undefined as never);
  },
}));

// (#9c) Mirror on the main side: no main section exposes nothing.
interface NoMainContract extends PluginContract {
  renderer: {
    data: {
      theme: string;
    };
  };
}

definePluginMain<NoMainContract>(() => ({
  register() {},
  activate(ctx) {
    // @ts-expect-error — no main.data section, so no key is exposable
    ctx.data.expose("items", undefined as never);
    // @ts-expect-error — "theme" is a renderer.data key, not exposable from main
    ctx.data.expose("theme", undefined as never);
  },
  deactivate() {},
}));

// (#10) UntypedKey escape hatch still works for foreign keys.
function _foreignKey(ctx: MainActivationContext<TestContract>) {
  const p = ctx.data.get<string>("plugin:other/status");
  void p;
  ctx.data.on<string>("plugin:other/status", (v: string) => {
    const _check: string = v;
    void _check;
  });
}
void _foreignKey;

// =========================================================================
// Job 2 — JsComponent<P, C> threads contract
// =========================================================================

// (#11) JsComponent<P, C> factory receives JsComponentContext<C>.
const _typedFactory: JsComponent<EmptySlotProps, TestContract> = (
  _el,
  _props,
  ctx
) => {
  // ctx.data.get("counter") should infer as Promise, not `unknown`.
  const val = ctx.data.get("counter");
  void val;
  return {};
};
void _typedFactory;

// (#12) JsComponentData<C> rejects keys absent from the contract.
function _rejectAbsentKey(_data: JsComponentData<TestContract>) {
  // @ts-expect-error — "bogus" is not in TestContract's data keys
  _data.get("bogus");
}
void _rejectAbsentKey;

// =========================================================================
// Job 3 — verb consistency: JsComponentData uses `on`, not `subscribe`
// =========================================================================

// (#13) JsComponentData has `on`, not `subscribe`.
function _verbCheck(data: JsComponentData<TestContract>) {
  // `on` exists.
  data.on("counter", () => {});
  // @ts-expect-error — `subscribe` does not exist on JsComponentData
  data.subscribe("counter", () => {});
}
void _verbCheck;

// =========================================================================
// Job 4 — capability parity
// =========================================================================

// (#14) JsComponentContext carries commands and events.
function _jsCapabilities(ctx: JsComponentContext<TestContract>) {
  void ctx.commands.call;
  void ctx.commands.stream;
  void ctx.events.on;
  void ctx.events.emit;
}
void _jsCapabilities;

// (#15) RendererActivationContext carries commands and events.
function _rendererCapabilities(ctx: RendererActivationContext<TestContract>) {
  void ctx.commands.call;
  void ctx.commands.stream;
  void ctx.events.on;
  void ctx.events.emit;
}
void _rendererCapabilities;

// (#16) MainActivationContext carries commands and events.
function _mainCapabilities(ctx: MainActivationContext<TestContract>) {
  void ctx.commands.call;
  void ctx.commands.stream;
  void ctx.events.on;
  void ctx.events.emit;
}
void _mainCapabilities;

// (#17) MainRegistrar has no I/O surface.
definePluginMain<TestContract>(() => ({
  register(reg) {
    // @ts-expect-error — registrar has no `data` namespace
    reg.data;
    return undefined;
  },
  activate(_ctx) {},
  deactivate() {},
}));

definePluginMain<TestContract>(() => ({
  register(reg) {
    // @ts-expect-error — registrar has no `commands` namespace
    reg.commands;
    return undefined;
  },
  activate(_ctx) {},
  deactivate() {},
}));

definePluginMain<TestContract>(() => ({
  register(reg) {
    // @ts-expect-error — registrar has no `events` namespace
    reg.events;
    return undefined;
  },
  activate(_ctx) {},
  deactivate() {},
}));

// (#18) RendererRegistrar has no I/O surface.
definePluginRenderer<TestContract>(() => ({
  register(reg) {
    // @ts-expect-error — registrar has no `data` namespace
    reg.data;
    return undefined;
  },
}));

definePluginRenderer<TestContract>(() => ({
  register(reg) {
    // @ts-expect-error — registrar has no `commands` namespace
    reg.commands;
    return undefined;
  },
}));

definePluginRenderer<TestContract>(() => ({
  register(reg) {
    // @ts-expect-error — registrar has no `events` namespace
    reg.events;
    return undefined;
  },
}));
