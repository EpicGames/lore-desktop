// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { definePluginMain, isPluginMainEntry } from "../definePlugin";
import {
  definePluginRenderer,
  isPluginRendererEntry,
} from "../renderer/definePluginRenderer";

describe("definePluginRenderer brand discrimination", () => {
  const rendererEntry = definePluginRenderer(() => ({
    register() {
      return undefined;
    },
  }));

  const mainEntry = definePluginMain(() => ({
    register() {
      return undefined;
    },
    activate() {
      // no-op — only the entry shape matters for brand discrimination
    },
    deactivate() {
      // no-op — only the entry shape matters for brand discrimination
    },
  }));

  it("isPluginRendererEntry accepts a renderer entry", () => {
    expect(isPluginRendererEntry(rendererEntry)).toBe(true);
  });

  it("isPluginRendererEntry rejects a main entry", () => {
    expect(isPluginRendererEntry(mainEntry)).toBe(false);
  });

  it("isPluginMainEntry accepts a main entry", () => {
    expect(isPluginMainEntry(mainEntry)).toBe(true);
  });

  it("isPluginMainEntry rejects a renderer entry", () => {
    expect(isPluginMainEntry(rendererEntry)).toBe(false);
  });

  it("isPluginRendererEntry rejects non-objects", () => {
    expect(isPluginRendererEntry(null)).toBe(false);
    expect(isPluginRendererEntry(undefined)).toBe(false);
    expect(isPluginRendererEntry(42)).toBe(false);
    expect(isPluginRendererEntry("string")).toBe(false);
  });

  it("brand is non-enumerable", () => {
    expect(Object.keys(rendererEntry)).not.toContain(
      Symbol.for("lore.plugin.rendererEntry")
    );
    const spread = { ...rendererEntry };
    expect(isPluginRendererEntry(spread)).toBe(false);
  });
});
