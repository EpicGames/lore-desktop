// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createHash } from "node:crypto";
import { createRequire } from "node:module";

import { describe, expect, it } from "vitest";

import {
  PLUGIN_EXTERNALS,
  PLUGIN_EXTERNAL_NAMED_EXPORTS,
} from "../pluginExternals.mjs";
import {
  buildImportMap,
  findChunkUrl,
  pluginImportMap,
  sanitizeKey,
} from "../vitePluginImportMap";

// Minimal Bundle shape — mirrors the structural type the plugin uses
// internally. We deliberately do NOT import rollup's OutputBundle here:
// rollup isn't hoisted into node_modules under the pnpm setup and the
// plugin only reads two fields off each chunk, so the structural type
// is sufficient for both the production code and these tests.
interface BundleChunk {
  type: string;
  name?: string | null;
  fileName: string;
  imports?: string[];
  viteMetadata?: { importedCss?: Set<string> };
}
type Bundle = Record<string, BundleChunk>;

function makeChunkBundle(
  chunks: {
    name?: string | null;
    fileName: string;
    css?: string[];
    imports?: string[];
  }[]
): Bundle {
  const bundle: Bundle = {};
  for (const c of chunks) {
    bundle[c.fileName] = {
      type: "chunk",
      name: c.name ?? null,
      fileName: c.fileName,
      ...(c.imports ? { imports: c.imports } : {}),
      ...(c.css ? { viteMetadata: { importedCss: new Set(c.css) } } : {}),
    };
  }
  return bundle;
}

describe("sanitizeKey", () => {
  it("strips a leading @ and replaces / with -", () => {
    expect(sanitizeKey("@lore-vcs/desktop-plugins-sdk")).toBe(
      "lore-vcs-desktop-plugins-sdk"
    );
    expect(sanitizeKey("@lore-vcs/desktop-plugins-sdk/renderer")).toBe(
      "lore-vcs-desktop-plugins-sdk-renderer"
    );
    expect(sanitizeKey("@epicgames/eds-react")).toBe("epicgames-eds-react");
  });

  it("replaces every separator, not just the first", () => {
    expect(sanitizeKey("@scope/a/b/c")).toBe("scope-a-b-c");
  });

  it("leaves non-scoped specifiers intact except path separators", () => {
    expect(sanitizeKey("react")).toBe("react");
    expect(sanitizeKey("react-dom")).toBe("react-dom");
    expect(sanitizeKey("react/jsx-runtime")).toBe("react-jsx-runtime");
  });

  it("produces collision-free keys for every PLUGIN_EXTERNALS entry", () => {
    const seen = new Set<string>();
    for (const spec of PLUGIN_EXTERNALS) {
      const key = sanitizeKey(spec);
      expect(seen.has(key)).toBe(false);
      seen.add(key);
    }
    expect(seen.size).toBe(PLUGIN_EXTERNALS.length);
  });
});

describe("findChunkUrl", () => {
  it("returns the relative chunk URL for a matching chunk name", () => {
    const bundle = makeChunkBundle([
      {
        name: "plugin-deps/react",
        fileName: "assets/plugin-deps/react-abc1.js",
      },
      { name: "main", fileName: "assets/main-xyz9.js" },
    ]);
    expect(findChunkUrl(bundle, "plugin-deps/react")).toBe(
      "./assets/plugin-deps/react-abc1.js"
    );
  });

  it("returns null when no chunk matches", () => {
    const bundle = makeChunkBundle([
      { name: "main", fileName: "assets/main-xyz9.js" },
    ]);
    expect(findChunkUrl(bundle, "plugin-deps/react")).toBeNull();
  });
});

describe("buildImportMap", () => {
  it("emits exactly one import per PLUGIN_EXTERNALS and nothing else", () => {
    const bundle = makeChunkBundle(
      PLUGIN_EXTERNALS.map((s) => ({
        name: `plugin-deps/${sanitizeKey(s)}`,
        fileName: `assets/plugin-deps/${sanitizeKey(s)}-h.js`,
      }))
    );

    const { imports, missing, cssFiles } = buildImportMap({
      bundle,
      externals: PLUGIN_EXTERNALS,
    });

    expect(missing).toEqual([]);
    for (const spec of PLUGIN_EXTERNALS) {
      expect(imports[spec]).toBe(
        `./assets/plugin-deps/${sanitizeKey(spec)}-h.js`
      );
    }
    expect(Object.keys(imports)).toHaveLength(PLUGIN_EXTERNALS.length);
    // No CSS metadata on these chunks -> no css files collected.
    expect(cssFiles).toEqual([]);
  });

  // Icons resolve through the barrel, so a subpath must never become a key.
  it("emits no per-icon entries", () => {
    const bundle = makeChunkBundle(
      PLUGIN_EXTERNALS.map((s) => ({
        name: `plugin-deps/${sanitizeKey(s)}`,
        fileName: `assets/plugin-deps/${sanitizeKey(s)}-h.js`,
      }))
    );

    const { imports } = buildImportMap({
      bundle,
      externals: PLUGIN_EXTERNALS,
    });

    expect(
      Object.keys(imports).filter((k) =>
        k.startsWith("@epicgames/eds-react/icons/")
      )
    ).toEqual([]);
  });

  it("records missing externals when their entry chunk is absent", () => {
    const bundle = makeChunkBundle([]);
    const { imports, missing, cssFiles } = buildImportMap({
      bundle,
      externals: ["react"],
    });
    expect(imports).toEqual({});
    expect(missing).toEqual(["react"]);
    expect(cssFiles).toEqual([]);
  });

  it("collects deduped, sorted importedCss from referenced chunks", () => {
    const bundle = makeChunkBundle([
      {
        name: "plugin-deps/epicgames-eds-react",
        fileName: "assets/plugin-deps/epicgames-eds-react-h.js",
        css: ["assets/eds-react-DWATRkdi.css"],
        imports: ["assets/createIcon-h.js"],
      },
      {
        // Re-declares the parent's CSS to prove dedupe.
        fileName: "assets/createIcon-h.js",
        css: [
          "assets/createIcon-48gMhMU-.css",
          "assets/eds-react-DWATRkdi.css",
        ],
      },
    ]);

    const { cssFiles } = buildImportMap({
      bundle,
      externals: ["@epicgames/eds-react"],
    });

    // Deduped (eds-react CSS appears once) and sorted.
    expect(cssFiles).toEqual([
      "./assets/createIcon-48gMhMU-.css",
      "./assets/eds-react-DWATRkdi.css",
    ]);
  });

  it("collects CSS transitively from chunks the entry statically imports", () => {
    // Mirrors the real build: the named plugin-deps entry carries no CSS of
    // its own; its EDS/icon CSS lives in the shared child chunks it imports.
    const bundle = makeChunkBundle([
      {
        name: "plugin-deps/epicgames-eds-react",
        fileName: "assets/plugin-deps/epicgames-eds-react-h.js",
        imports: [
          "assets/_urc-plugin-deps_eds-shared-h.js",
          "assets/createIcon-h.js",
        ],
      },
      {
        // shared child chunk that actually owns the big EDS CSS
        fileName: "assets/_urc-plugin-deps_eds-shared-h.js",
        css: ["assets/_urc-plugin-deps_eds-shared.css"],
      },
      {
        fileName: "assets/createIcon-h.js",
        css: ["assets/createIcon.css"],
      },
    ]);

    const { cssFiles } = buildImportMap({
      bundle,
      externals: ["@epicgames/eds-react"],
    });

    expect(cssFiles).toEqual([
      "./assets/_urc-plugin-deps_eds-shared.css",
      "./assets/createIcon.css",
    ]);
  });

  it("does not infinitely loop on a cyclic import graph", () => {
    const bundle = makeChunkBundle([
      {
        name: "plugin-deps/epicgames-eds-react",
        fileName: "assets/a.js",
        imports: ["assets/b.js"],
        css: ["assets/a.css"],
      },
      {
        fileName: "assets/b.js",
        imports: ["assets/a.js"],
        css: ["assets/b.css"],
      },
    ]);

    const { cssFiles } = buildImportMap({
      bundle,
      externals: ["@epicgames/eds-react"],
    });

    expect(cssFiles).toEqual(["./assets/a.css", "./assets/b.css"]);
  });
});

describe("pluginImportMap.transformIndexHtml", () => {
  function callTransform(
    plugin: ReturnType<typeof pluginImportMap>,
    html: string,
    ctx: { server?: object; filename: string; bundle?: Bundle }
  ): unknown {
    const hook = plugin.transformIndexHtml as
      | { handler: (h: string, c: typeof ctx) => unknown }
      | ((h: string, c: typeof ctx) => unknown);
    if (typeof hook === "function") return hook(html, ctx);
    return hook.handler(html, ctx);
  }

  it("returns the html unchanged when ctx.server is set (dev no-op)", () => {
    const plugin = pluginImportMap();
    const result = callTransform(plugin, "<html></html>", {
      server: {},
      filename: "/abs/index.html",
      bundle: makeChunkBundle([]),
    });
    expect(result).toBe("<html></html>");
  });

  it("returns the html unchanged when filename does not end in index.html", () => {
    const plugin = pluginImportMap();
    const result = callTransform(plugin, "<html></html>", {
      filename: "/abs/console.html",
      bundle: makeChunkBundle([]),
    });
    expect(result).toBe("<html></html>");
  });

  const CSP_META_HEAD =
    "<html><head><meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'self'; script-src 'self' urc-plugin:;\" />";

  // transformIndexHtml throws unless every PLUGIN_EXTERNALS entry has a chunk,
  // so a bundle exercising anything else still has to carry the full set.
  function externalChunks(): Parameters<typeof makeChunkBundle>[0] {
    return PLUGIN_EXTERNALS.map((s) => ({
      name: `plugin-deps/${sanitizeKey(s)}`,
      fileName: `assets/plugin-deps/${sanitizeKey(s)}-h.js`,
    }));
  }

  it("throws when a registered external has no entry chunk", () => {
    const plugin = pluginImportMap();
    const chunks = externalChunks().filter(
      (c) => c.name !== `plugin-deps/${sanitizeKey("@epicgames/eds-react")}`
    );
    expect(() =>
      callTransform(plugin, "<html></html>", {
        filename: "/abs/index.html",
        bundle: makeChunkBundle(chunks),
      })
    ).toThrow(/no entry chunk emitted for: @epicgames\/eds-react/);
  });

  it("emits importmap + stylesheet links for plugin-deps CSS, deduped against existing links", () => {
    const plugin = pluginImportMap();
    // The eds-react external transitively owns two CSS files via a shared child
    // chunk; the html already links one of them (host-injected).
    const chunks = externalChunks().filter(
      (c) => c.name !== `plugin-deps/${sanitizeKey("@epicgames/eds-react")}`
    );
    chunks.push(
      {
        name: "plugin-deps/epicgames-eds-react",
        fileName: "assets/plugin-deps/epicgames-eds-react-h.js",
        imports: ["assets/shared-h.js"],
        css: ["assets/eds-react.css"],
      },
      {
        fileName: "assets/shared-h.js",
        css: ["assets/Tag-shared.css"],
      }
    );
    const bundle = makeChunkBundle(chunks);
    const html =
      CSP_META_HEAD +
      '<link rel="stylesheet" href="./assets/Tag-shared.css"></head><body></body></html>';

    const result = callTransform(plugin, html, {
      filename: "/abs/index.html",
      bundle,
    }) as {
      html: string;
      tags: { tag: string; attrs: Record<string, string> }[];
    };

    const importmapTags = result.tags.filter(
      (t) => t.tag === "script" && t.attrs.type === "importmap"
    );
    expect(importmapTags).toHaveLength(1);

    const linkHrefs = result.tags
      .filter((t) => t.tag === "link")
      .map((t) => t.attrs.href);
    // eds-react.css is new -> linked; Tag-shared.css already in html -> skipped.
    expect(linkHrefs).toContain("./assets/eds-react.css");
    expect(linkHrefs).not.toContain("./assets/Tag-shared.css");
  });
  it("adds the import map's sha256 hash to the CSP script-src", () => {
    const plugin = pluginImportMap();
    const result = callTransform(
      plugin,
      CSP_META_HEAD + "</head><body></body></html>",
      { filename: "/abs/index.html", bundle: makeChunkBundle(externalChunks()) }
    ) as {
      html: string;
      tags: { tag: string; attrs: Record<string, string>; children: string }[];
    };

    const importMap = result.tags.find((t) => t.attrs.type === "importmap");
    const digest = createHash("sha256")
      .update(importMap!.children)
      .digest("base64");
    expect(result.html).toContain(
      `script-src 'self' urc-plugin: 'sha256-${digest}';`
    );
    expect(result.html).not.toContain("unsafe-inline");
  });

  it("throws when the page has no CSP to carry the import map hash", () => {
    const plugin = pluginImportMap();
    expect(() =>
      callTransform(plugin, "<html></html>", {
        filename: "/abs/index.html",
        bundle: makeChunkBundle(externalChunks()),
      })
    ).toThrow(/no Content-Security-Policy/);
  });
});

describe("PLUGIN_EXTERNAL_NAMED_EXPORTS coverage", () => {
  // Drift detector: every name we declare in the hand-list must actually
  // exist on the runtime module's exports. If a future React major drops
  // an export, the test fails before plugin authors hit a runtime
  // `undefined`. The test does NOT require the list to be complete —
  // adding a new export is opt-in (we only ship what we've validated).
  const requireFromHere = createRequire(import.meta.url);

  for (const [specifier, declaredNames] of Object.entries(
    PLUGIN_EXTERNAL_NAMED_EXPORTS
  )) {
    it(`every declared name for "${specifier}" exists on the runtime module`, () => {
      const mod = requireFromHere(specifier) as Record<string, unknown>;
      const runtimeKeys = new Set(Object.keys(mod));
      for (const name of declaredNames) {
        expect(runtimeKeys.has(name)).toBe(true);
      }
    });
  }
});

describe("pluginImportMap.config + virtual modules", () => {
  it("resolveId converts urc-plugin-deps:<sanitized> source into a \\0-prefixed virtual ID", () => {
    const plugin = pluginImportMap();
    const resolveId = plugin.resolveId as
      | ((src: string) => string | null)
      | { handler: (src: string) => string | null };
    const fn = typeof resolveId === "function" ? resolveId : resolveId.handler;
    const out = fn.call(plugin, "urc-plugin-deps:react");
    expect(out).toBe("\0urc-plugin-deps:react");
    expect(fn.call(plugin, "react")).toBeNull();
  });

  it("load returns named-export re-export source for CJS specifiers (react)", () => {
    const plugin = pluginImportMap();
    const load = plugin.load as
      | ((id: string) => string | null)
      | { handler: (id: string) => string | null };
    const fn = typeof load === "function" ? load : load.handler;
    const src = String(fn.call(plugin, "\0urc-plugin-deps:react"));
    expect(src).toContain('import * as M from "react"');
    expect(src).toContain("export default M;");
    // Critical: react is CJS and `export *` doesn't surface named bindings
    // through Rollup's static analysis. Each name must appear as an
    // explicit `export const NAME = M.NAME;`.
    expect(src).toContain("export const useState = M.useState;");
    expect(src).toContain("export const forwardRef = M.forwardRef;");
    // No `export * from` for CJS specifiers — would drop named exports.
    expect(src).not.toContain('export * from "react"');
  });

  it("load returns export-* re-export source for ESM-source specifiers", () => {
    const plugin = pluginImportMap();
    const load = plugin.load as
      | ((id: string) => string | null)
      | { handler: (id: string) => string | null };
    const fn = typeof load === "function" ? load : load.handler;
    const src = String(
      fn.call(plugin, "\0urc-plugin-deps:lore-vcs-desktop-plugins-sdk-react")
    );
    expect(src).toContain(
      'import * as M from "@lore-vcs/desktop-plugins-sdk/react"'
    );
    expect(src).toContain("export default M;");
    expect(src).toContain(
      'export * from "@lore-vcs/desktop-plugins-sdk/react"'
    );
  });

  it("load returns null for unknown IDs", () => {
    const plugin = pluginImportMap();
    const load = plugin.load as
      | ((id: string) => string | null)
      | { handler: (id: string) => string | null };
    const fn = typeof load === "function" ? load : load.handler;
    expect(fn.call(plugin, "/some/regular/file.ts")).toBeNull();
    expect(fn.call(plugin, "\0urc-plugin-deps:not-a-known-key")).toBeNull();
  });

  it("config merges PLUGIN_EXTERNALS entries into rollupOptions.input as virtual sources", () => {
    const plugin = pluginImportMap();
    const cfg = (
      plugin as unknown as {
        config: (
          c: Record<string, unknown>,
          env?: unknown
        ) => Record<string, unknown> | void;
      }
    ).config(
      { build: { rollupOptions: { input: { main: "./index.html" } } } },
      undefined
    );
    const input = (
      cfg as { build: { rollupOptions: { input: Record<string, string> } } }
    ).build.rollupOptions.input;
    expect(input.main).toBe("./index.html");
    for (const spec of PLUGIN_EXTERNALS) {
      const key = `plugin-deps/${sanitizeKey(spec)}`;
      expect(input[key]).toBe(`urc-plugin-deps:${sanitizeKey(spec)}`);
    }
  });
});
