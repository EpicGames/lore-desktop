// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Runtime tests for construction-time validation added to lazySlot,
// defineJsComponent, definePluginMain, and definePluginRenderer. Each
// factory now throws a TypeError for invalid inputs, and the frozen-entry
// guard produces a descriptive error naming the SDK function instead of an
// opaque engine TypeError.

import { describe, expect, it } from "vitest";

import { defineJsComponent, isJsComponent } from "../defineJsComponent";
import { definePluginMain, isPluginMainEntry } from "../definePlugin";
import {
  definePluginRenderer,
  isPluginRendererEntry,
} from "../renderer/definePluginRenderer";
import { isLazySlot, lazySlot } from "../slots";

// =========================================================================
// lazySlot — loader must be a function
// =========================================================================

describe("lazySlot construction validation", () => {
  it("throws TypeError for a number", () => {
    expect(() => lazySlot(42 as never)).toThrow(TypeError);
  });

  it("throws TypeError for undefined", () => {
    expect(() => lazySlot(undefined as never)).toThrow(TypeError);
  });

  it("succeeds with a valid loader and passes its own predicate", () => {
    const result = lazySlot(() => Promise.resolve({ default: () => null }));
    expect(isLazySlot(result)).toBe(true);
  });
});

// =========================================================================
// defineJsComponent — factory must be a function
// =========================================================================

describe("defineJsComponent construction validation", () => {
  it("throws TypeError for null", () => {
    expect(() => defineJsComponent(null as never)).toThrow(TypeError);
  });

  it("succeeds with a valid factory and passes its own predicate", () => {
    const result = defineJsComponent((_el, _props, _ctx) => ({}));
    expect(isJsComponent(result)).toBe(true);
  });
});

// =========================================================================
// definePluginMain — entry shape and frozen-entry guard
// =========================================================================

describe("definePluginMain construction validation", () => {
  it("throws TypeError when factory returns an object missing register/activate/deactivate", () => {
    expect(() => definePluginMain(() => ({}) as never)).toThrow(TypeError);
  });

  it("throws TypeError with a descriptive message for a frozen entry", () => {
    let caught: unknown;
    try {
      definePluginMain(
        () =>
          Object.freeze({
            register() {
              return undefined;
            },
            activate() {
              return undefined;
            },
            deactivate() {
              return undefined;
            },
          }) as never
      );
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(TypeError);
    expect((caught as Error).message).toContain("definePluginMain");
    expect((caught as Error).message).toMatch(/frozen|non-extensible/i);
  });

  it("succeeds with a well-formed entry and passes its own predicate", () => {
    const result = definePluginMain(() => ({
      register() {
        return undefined;
      },
      activate() {
        return undefined;
      },
      deactivate() {
        return undefined;
      },
    }));
    expect(isPluginMainEntry(result)).toBe(true);
  });
});

// =========================================================================
// definePluginRenderer — entry shape and frozen-entry guard
// =========================================================================

describe("definePluginRenderer construction validation", () => {
  it("throws TypeError when factory returns an object missing register", () => {
    expect(() => definePluginRenderer(() => ({}) as never)).toThrow(TypeError);
  });

  it("throws TypeError with a descriptive message for a frozen entry", () => {
    let caught: unknown;
    try {
      definePluginRenderer(
        () =>
          Object.freeze({
            register() {
              return undefined;
            },
          }) as never
      );
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(TypeError);
    expect((caught as Error).message).toContain("definePluginRenderer");
    expect((caught as Error).message).toMatch(/frozen|non-extensible/i);
  });

  it("succeeds with a well-formed entry and passes its own predicate", () => {
    const result = definePluginRenderer(() => ({
      register() {
        return undefined;
      },
    }));
    expect(isPluginRendererEntry(result)).toBe(true);
  });
});
