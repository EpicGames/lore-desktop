// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { setPluginPaths } from "@renderer/plugins/pluginPathRegistry";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { resolvePluginEntryUrl } from "../resolvePluginEntryUrl";

describe("resolvePluginEntryUrl — prod path (urc-plugin://)", () => {
  // Vitest sets import.meta.env.DEV = true by default. Flip it off for
  // this block so we exercise the packaged-build code path.
  let originalDev: boolean;
  beforeEach(() => {
    originalDev = import.meta.env.DEV;
    (import.meta.env as unknown as { DEV: boolean }).DEV = false;
  });
  afterEach(() => {
    (import.meta.env as unknown as { DEV: boolean }).DEV = originalDev;
  });

  it("composes an urc-plugin URL from the plugin id and entry src", () => {
    const url = resolvePluginEntryUrl("simple-plugin", "main.js");
    expect(url).toBe("urc-plugin://plugins/simple-plugin/main.js");
  });

  it("encodes scoped plugin ids so the slash isn't read as a path boundary", () => {
    const url = resolvePluginEntryUrl("@urc/hello", "widget.js");
    expect(url).toBe("urc-plugin://plugins/%40urc%2Fhello/widget.js");
  });

  it("preserves nested entry src paths as-is", () => {
    const url = resolvePluginEntryUrl("@urc/hello", "dist/widgets/main.js");
    expect(url).toBe(
      "urc-plugin://plugins/%40urc%2Fhello/dist/widgets/main.js"
    );
  });

  it("leads the path with g<generation> when a generation is supplied", () => {
    const url = resolvePluginEntryUrl("simple-plugin", "main.js", 7);
    expect(url).toBe("urc-plugin://plugins/g7/simple-plugin/main.js");
  });

  it("omits the generation segment when no generation is supplied", () => {
    const url = resolvePluginEntryUrl("simple-plugin", "main.js", undefined);
    expect(url).toBe("urc-plugin://plugins/simple-plugin/main.js");
  });

  it("emits g0 — generation zero is a real generation, not absent", () => {
    const url = resolvePluginEntryUrl("simple-plugin", "main.js", 0);
    expect(url).toBe("urc-plugin://plugins/g0/simple-plugin/main.js");
  });

  // A query would not carry over to the entry's relative chunk imports, so
  // an unchanged chunk would keep its module state across generations.
  it("gives each generation its own chunk URLs", () => {
    const chunkOf = (generation: number) =>
      new URL(
        "./chunks/page-ABC.js",
        resolvePluginEntryUrl("@urc/hello", "dist/renderer.js", generation)
      ).href;

    expect(chunkOf(1)).toBe(
      "urc-plugin://plugins/g1/%40urc%2Fhello/dist/chunks/page-ABC.js"
    );
    expect(chunkOf(2)).not.toBe(chunkOf(1));
  });
});

describe("resolvePluginEntryUrl — dev path (vite /@fs/)", () => {
  let originalDev: boolean;
  beforeEach(() => {
    originalDev = import.meta.env.DEV;
    (import.meta.env as unknown as { DEV: boolean }).DEV = true;
  });
  afterEach(() => {
    (import.meta.env as unknown as { DEV: boolean }).DEV = originalDev;
  });

  it("rewrites to vite's /@fs/ path when the pluginPathRegistry is seeded", () => {
    setPluginPaths({ "@urc/hello": "/abs/path/to/hello" });
    const url = resolvePluginEntryUrl("@urc/hello", "dist/widgets/chip.js");
    expect(url).toBe("/@fs//abs/path/to/hello/dist/widgets/chip.js");
  });

  it("falls through to urc-plugin:// when the pluginPathRegistry has no entry for the pluginId", () => {
    // Unknown ids surface as an immediate import error rather than a
    // silent miss — preferred over swapping in a stale URL.
    const url = resolvePluginEntryUrl("@urc/unregistered", "main.js");
    expect(url).toBe("urc-plugin://plugins/%40urc%2Funregistered/main.js");
  });

  it("appends ?v=<generation> to the /@fs/ URL when a generation is supplied", () => {
    setPluginPaths({ "@urc/hello": "/abs/path/to/hello" });
    const url = resolvePluginEntryUrl("@urc/hello", "dist/widgets/chip.js", 7);
    expect(url).toBe("/@fs//abs/path/to/hello/dist/widgets/chip.js?v=7");
  });

  it("leaves the /@fs/ URL untouched when no generation is supplied", () => {
    setPluginPaths({ "@urc/hello": "/abs/path/to/hello" });
    const url = resolvePluginEntryUrl(
      "@urc/hello",
      "dist/widgets/chip.js",
      undefined
    );
    expect(url).toBe("/@fs//abs/path/to/hello/dist/widgets/chip.js");
  });

  it.each([
    ["#", "/abs/a#b", "/@fs//abs/a%23b/dist/r.js?v=1"],
    ["?", "/abs/a?b", "/@fs//abs/a%3Fb/dist/r.js?v=1"],
    ["%", "/abs/a%41b", "/@fs//abs/a%2541b/dist/r.js?v=1"],
    ["space", "/abs/a b", "/@fs//abs/a%20b/dist/r.js?v=1"],
  ])(
    "encodes %s in the plugin path so the URL names that path",
    (_label, pluginPath, expected) => {
      setPluginPaths({ "@urc/hello": pluginPath });
      expect(resolvePluginEntryUrl("@urc/hello", "dist/r.js", 1)).toBe(
        expected
      );
    }
  );

  it("encodes reserved characters in the entry src too", () => {
    setPluginPaths({ "@urc/hello": "/abs/hello" });
    expect(resolvePluginEntryUrl("@urc/hello", "dist/a#b.js")).toBe(
      "/@fs//abs/hello/dist/a%23b.js"
    );
  });

  // Interpolated raw, "%2e%2e" is a dot segment the URL parser resolves,
  // which reached files outside the plugin dir through /@fs/.
  it("does not let an encoded dot segment in src normalize out of the plugin dir", () => {
    setPluginPaths({ "@urc/hello": "/abs/hello" });
    const url = resolvePluginEntryUrl(
      "@urc/hello",
      "dist/%2e%2e/%2E%2E/other/secret.js"
    );
    expect(new URL(url, "http://localhost").pathname).toBe(
      "/@fs//abs/hello/dist/%252e%252e/%252E%252E/other/secret.js"
    );
  });

  it("keeps a Windows drive-letter colon readable by Vite's decodeURI", () => {
    setPluginPaths({ "@urc/hello": "C:/Users/me/plugins/hello" });
    expect(resolvePluginEntryUrl("@urc/hello", "dist/r.js")).toBe(
      "/@fs/C:/Users/me/plugins/hello/dist/r.js"
    );
  });

  it("appends the generation on the urc-plugin:// fall-through too", () => {
    const url = resolvePluginEntryUrl("@urc/unregistered", "main.js", 2);
    expect(url).toBe("urc-plugin://plugins/g2/%40urc%2Funregistered/main.js");
  });
});
