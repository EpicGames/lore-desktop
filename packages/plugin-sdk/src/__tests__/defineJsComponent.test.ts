// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import {
  createJsComponent,
  defineJsComponent,
  isJsComponent,
} from "../defineJsComponent";
import { isLazySlot, lazySlot } from "../slots";

import type { JsComponent } from "../jsComponent";
import type { PluginContract } from "../pluginContract";
import type { EmptySlotProps } from "../slots";

describe("defineJsComponent brand discrimination", () => {
  const factory: JsComponent<EmptySlotProps, PluginContract> = (
    _el,
    _props,
    _ctx
  ) => ({});
  const branded = defineJsComponent(factory);

  it("isJsComponent accepts a branded JsComponent", () => {
    expect(isJsComponent(branded)).toBe(true);
  });

  it("isJsComponent rejects a plain function", () => {
    expect(isJsComponent(factory)).toBe(false);
  });

  it("isJsComponent rejects non-objects", () => {
    expect(isJsComponent(null)).toBe(false);
    expect(isJsComponent(undefined)).toBe(false);
    expect(isJsComponent(42)).toBe(false);
    expect(isJsComponent("string")).toBe(false);
  });

  it("brand is non-enumerable", () => {
    expect(Object.keys(branded)).toHaveLength(0);
    const spread = { ...branded };
    expect(isJsComponent(spread)).toBe(false);
  });

  it("__factory is non-enumerable and holds the original factory", () => {
    expect(branded.__factory).toBe(factory);
    expect(Object.keys(branded)).not.toContain("__factory");
  });

  // Cross-brand discrimination: a JsComponent is not a lazy slot and vice versa.
  it("isLazySlot rejects a branded JsComponent", () => {
    expect(isLazySlot(branded)).toBe(false);
  });

  it("isJsComponent rejects a branded lazy slot", () => {
    const lazy = lazySlot(() => Promise.resolve({ default: () => null }));
    expect(isJsComponent(lazy)).toBe(false);
  });
});

describe("createJsComponent curried factory", () => {
  const jsComponent = createJsComponent<PluginContract>();

  it("produces a branded JsComponent", () => {
    const branded = jsComponent<EmptySlotProps>((_el, _props, _ctx) => ({}));
    expect(isJsComponent(branded)).toBe(true);
  });

  it("__factory holds the original factory", () => {
    const factory: JsComponent<EmptySlotProps, PluginContract> = (
      _el,
      _props,
      _ctx
    ) => ({});
    const branded = jsComponent(factory);
    expect(branded.__factory).toBe(factory);
  });

  it("brand is non-enumerable", () => {
    const branded = jsComponent<EmptySlotProps>((_el, _props, _ctx) => ({}));
    expect(Object.keys(branded)).toHaveLength(0);
  });
});
