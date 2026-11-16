// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Runtime tests for the four brand predicates. The primary regression under
// test: the branders use Object.defineProperty, which works on functions as
// well as objects, so a `typeof === "object"` gate in the predicate made a
// branded function fail its own predicate — the same shape-vs-brand
// inversion as the slot bug, in the opposite direction.

import { describe, expect, it } from "vitest";

import { isJsComponent } from "../defineJsComponent";
import { isPluginMainEntry } from "../definePlugin";
import { isPluginRendererEntry } from "../renderer/definePluginRenderer";
import { isLazySlot } from "../slots";

const BRAND_KEYS = {
  lazySlot: "lore.plugin.lazySlot",
  jsComponent: "lore.plugin.jsComponent",
  pluginMainEntry: "lore.plugin.mainEntry",
  pluginRendererEntry: "lore.plugin.rendererEntry",
} as const;

function brandValue(value: object, brandKey: string): void {
  Object.defineProperty(value, Symbol.for(brandKey), {
    value: true,
    enumerable: false,
    writable: false,
    configurable: false,
  });
}

// Non-values that every predicate must reject without throwing.
const NON_VALUES: readonly [string, unknown][] = [
  ["null", null],
  ["undefined", undefined],
  ["number (42)", 42],
  ["string", "string"],
  ["boolean (true)", true],
  ["unbranded object", {}],
  ["unbranded function", () => {}],
];

describe("isLazySlot — branded function regression", () => {
  it("accepts a branded FUNCTION", () => {
    const fn = () => Promise.resolve({ default: () => null });
    brandValue(fn, BRAND_KEYS.lazySlot);
    expect(isLazySlot(fn)).toBe(true);
  });

  it("accepts a branded OBJECT (no regression)", () => {
    const obj: Record<string, unknown> = {};
    brandValue(obj, BRAND_KEYS.lazySlot);
    expect(isLazySlot(obj)).toBe(true);
  });

  it.each(NON_VALUES)("rejects %s", (_label, value) => {
    expect(isLazySlot(value)).toBe(false);
  });
});

describe("isJsComponent — branded function regression", () => {
  it("accepts a branded FUNCTION", () => {
    const fn = (_el: unknown, _props: unknown, _ctx: unknown) => ({});
    brandValue(fn, BRAND_KEYS.jsComponent);
    expect(isJsComponent(fn)).toBe(true);
  });

  it("accepts a branded OBJECT (no regression)", () => {
    const obj: Record<string, unknown> = {};
    brandValue(obj, BRAND_KEYS.jsComponent);
    expect(isJsComponent(obj)).toBe(true);
  });

  it.each(NON_VALUES)("rejects %s", (_label, value) => {
    expect(isJsComponent(value)).toBe(false);
  });
});

describe("isPluginMainEntry — branded function regression", () => {
  it("accepts a branded FUNCTION", () => {
    const fn = () => {};
    brandValue(fn, BRAND_KEYS.pluginMainEntry);
    expect(isPluginMainEntry(fn)).toBe(true);
  });

  it("accepts a branded OBJECT (no regression)", () => {
    const obj: Record<string, unknown> = {};
    brandValue(obj, BRAND_KEYS.pluginMainEntry);
    expect(isPluginMainEntry(obj)).toBe(true);
  });

  it.each(NON_VALUES)("rejects %s", (_label, value) => {
    expect(isPluginMainEntry(value)).toBe(false);
  });
});

describe("isPluginRendererEntry — branded function regression", () => {
  it("accepts a branded FUNCTION", () => {
    const fn = () => {};
    brandValue(fn, BRAND_KEYS.pluginRendererEntry);
    expect(isPluginRendererEntry(fn)).toBe(true);
  });

  it("accepts a branded OBJECT (no regression)", () => {
    const obj: Record<string, unknown> = {};
    brandValue(obj, BRAND_KEYS.pluginRendererEntry);
    expect(isPluginRendererEntry(obj)).toBe(true);
  });

  it.each(NON_VALUES)("rejects %s", (_label, value) => {
    expect(isPluginRendererEntry(value)).toBe(false);
  });
});
