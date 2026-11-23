// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Renderer-side Vite plugin that closes the chunk-7 gap on packaged-mode plugin
// loading: native plugin bundles ship with bare-specifier imports (`import {
// useState } from "react"`, `import { Chip } from "@epicgames/eds-react"`,
// etc.) that the browser cannot resolve without an import map or a custom
// loader.
//
// What it does at build time:
// 1. Reads PLUGIN_EXTERNALS from scripts/pluginExternals.mjs (the single
//    source of truth shared with the plugin builder).
// 2. Adds one plugin-deps entry chunk to rollupOptions.input per
//    PLUGIN_EXTERNALS specifier — a Rollup virtual re-export module.
// 3. transformIndexHtml emits a <script type="importmap"> mapping each
//    bare specifier to its emitted chunk URL, head-prepended so it
//    parses before the main bundle script in <body>, and adds the map's
//    sha256 hash to the page's CSP script-src.
//
// EDS icons need no entry: the builder rewrites them onto the
// `@epicgames/eds-react` barrel, whose chunk already exports all ~1000 icon
// names.
//
// Dev mode is a no-op (apply: "build"). The chunk-7 `/@fs/` + Vite-
// transform path continues to handle bare imports in `pnpm dev`.

import {
  PLUGIN_EXTERNALS,
  PLUGIN_EXTERNAL_NAMED_EXPORTS,
} from "./pluginExternals.mjs";
import { addScriptSrcSources, scriptHashSource } from "./vitePluginCsp";

import type { HtmlTagDescriptor, Plugin } from "vite";

// Minimal structural types for the Rollup OutputBundle bits this plugin
// reads. Vite re-exports HtmlTagDescriptor + Plugin but not Rollup's
// types, and the rollup package isn't hoisted into node_modules under
// our pnpm setup. Mirroring the two fields we touch (chunk name +
// fileName, plus the `type` discriminant) avoids adding rollup as a
// direct dev dep just to import a typedef.
interface BundleChunk {
  type: string;
  name?: string | null;
  fileName: string;
  // FileNames of the other output chunks this chunk statically imports.
  // Rollup splits an entry chunk's vanilla-extract CSS into the SHARED
  // child chunks it imports (e.g. the named `plugin-deps/...eds` entry
  // imports a `_urc-plugin-deps_...` shared chunk + `createIcon-*` chunk
  // that actually carry the EDS/icon CSS). So CSS must be gathered by
  // walking this import graph, not just the entry chunk's own importedCss.
  imports?: string[];
  // Vite annotates each output chunk with the CSS assets its module graph
  // imported (vanilla-extract `*.styles.css` side-effect imports, in EDS's
  // case). This is a Vite-internal field not surfaced in the public Rollup
  // typedefs, but it is the canonical, deterministic chunk->CSS mapping —
  // the same data Vite uses to inject <link> tags for normal entry chunks.
  // We read it to link the CSS backing our externally-consumed plugin-deps
  // chunks, which Vite's own HTML injector never sees (they're referenced
  // only via the runtime importmap).
  viteMetadata?: { importedCss?: Set<string> };
}
type Bundle = Record<string, BundleChunk>;

const SOURCE_PREFIX = "urc-plugin-deps:";
const RESOLVED_PREFIX = "\0" + SOURCE_PREFIX;

// `@lore-vcs/desktop-plugins-sdk/renderer` -> `lore-vcs-desktop-plugins-sdk-renderer`.
// Strip leading '@', replace '/' with '-'. Used as both the Rollup input
// key suffix (`plugin-deps/<sanitized>`) and the virtual-module ID body.
export function sanitizeKey(specifier: string): string {
  return specifier.replace(/^@/, "").replace(/\//g, "-");
}

// Locate the emitted chunk for a given Rollup input key. Rollup's
// OutputChunk preserves the input-map key on `chunkInfo.name`, so we
// search the bundle for a chunk whose name matches.
function findChunk(bundle: Bundle, entryKey: string): BundleChunk | null {
  for (const fileName in bundle) {
    const item = bundle[fileName];
    if (item.type === "chunk" && item.name === entryKey) {
      return item;
    }
  }
  return null;
}

// Locate the emitted chunk's filename URL for a given Rollup input key.
export function findChunkUrl(bundle: Bundle, entryKey: string): string | null {
  const chunk = findChunk(bundle, entryKey);
  return chunk === null ? null : "./" + chunk.fileName;
}

export interface BuildImportMapInput {
  bundle: Bundle;
  externals: readonly string[];
}

export interface BuildImportMapOutput {
  imports: Record<string, string>;
  missing: string[];
  // Deduped, deterministically-ordered list of CSS asset URLs (./assets/…)
  // pulled in by the plugin-deps chunks. These back the EDS imports
  // the plugin pages resolve through the importmap; Vite's own HTML injector
  // never <link>s them because it can't see the runtime importmap, so we
  // must link them explicitly or plugin pages render unstyled in prod
  // (black icons, bare buttons) while dev (live per-import CSS) looks fine.
  cssFiles: string[];
}

// Collect the CSS a chunk pulls in, transitively following the chunks it
// statically imports. Rollup attributes an entry chunk's vanilla-extract
// CSS to the SHARED child chunks it imports (not the entry itself), so
// reading only the entry's importedCss misses the bulk of the EDS CSS.
// We walk `imports` (child chunk fileNames) and union every chunk's
// importedCss, guarding against cycles via `visited`.
function collectChunkCss(
  bundle: Bundle,
  chunk: BundleChunk | null,
  into: Set<string>,
  visited: Set<string> = new Set()
): void {
  if (chunk === null) return;
  if (visited.has(chunk.fileName)) return;
  visited.add(chunk.fileName);

  const css = chunk.viteMetadata?.importedCss;
  if (css) {
    for (const fileName of css) {
      into.add("./" + fileName);
    }
  }

  if (chunk.imports) {
    for (const childFileName of chunk.imports) {
      const child = bundle[childFileName];
      if (child && child.type === "chunk") {
        collectChunkCss(bundle, child, into, visited);
      }
    }
  }
}

// Produce the {imports} JSON for the importmap tag, the CSS assets the
// referenced chunks pull in, plus a list of any expected entries we
// couldn't find in the bundle (logged during build for diagnostic
// visibility; doesn't fail the build because Rollup may have culled an
// entry chunk if it had no consumers — unlikely for our case but worth
// tracking).
export function buildImportMap(
  input: BuildImportMapInput
): BuildImportMapOutput {
  const imports: Record<string, string> = {};
  const missing: string[] = [];
  const css = new Set<string>();

  for (const specifier of input.externals) {
    const key = `plugin-deps/${sanitizeKey(specifier)}`;
    const chunk = findChunk(input.bundle, key);
    if (chunk === null) {
      missing.push(specifier);
      continue;
    }
    imports[specifier] = "./" + chunk.fileName;
    collectChunkCss(input.bundle, chunk, css);
  }

  return { imports, missing, cssFiles: [...css].sort() };
}

export function pluginImportMap(): Plugin {
  const sanitizedToSpecifier: Record<string, string> = {};
  for (const specifier of PLUGIN_EXTERNALS) {
    sanitizedToSpecifier[sanitizeKey(specifier)] = specifier;
  }

  return {
    name: "urc-plugin-importmap",
    apply: "build",

    config(userConfig) {
      const extraInput: Record<string, string> = {};
      for (const specifier of PLUGIN_EXTERNALS) {
        const key = `plugin-deps/${sanitizeKey(specifier)}`;
        extraInput[key] = SOURCE_PREFIX + sanitizeKey(specifier);
      }

      const existing = userConfig.build?.rollupOptions?.input;
      let mergedInput: Record<string, string>;
      if (
        existing &&
        typeof existing === "object" &&
        !Array.isArray(existing)
      ) {
        mergedInput = {
          ...(existing as Record<string, string>),
          ...extraInput,
        };
      } else if (typeof existing === "string") {
        mergedInput = { main: existing, ...extraInput };
      } else if (Array.isArray(existing)) {
        mergedInput = { ...extraInput };
        for (const entry of existing) mergedInput[entry] = entry;
      } else {
        mergedInput = extraInput;
      }

      return {
        build: {
          rollupOptions: {
            input: mergedInput,
            // Force every entry chunk (including our plugin-deps virtual
            // modules) to preserve the source's full named-export
            // signature. Without this, Rollup defaults to "exports-only"
            // and is free to (a) tree-shake exports nothing else in the
            // graph imports and (b) rename public export names to short
            // aliases. Both are correct under Rollup's normal model — the
            // import-graph IS the contract — but our plugin-deps chunks
            // are consumed externally via the runtime importmap, which
            // Rollup can't see, so it MUST treat their signatures as
            // load-bearing.
            preserveEntrySignatures: "strict",
          },
        },
      };
    },

    resolveId(source) {
      if (source.startsWith(SOURCE_PREFIX)) {
        return RESOLVED_PREFIX + source.slice(SOURCE_PREFIX.length);
      }
      return null;
    },

    load(id) {
      if (!id.startsWith(RESOLVED_PREFIX)) return null;
      const sanitized = id.slice(RESOLVED_PREFIX.length);
      const specifier = sanitizedToSpecifier[sanitized];
      if (!specifier) return null;
      // Re-export the namespace as the default so consumers using
      // either `import X from "..."` or `import { X } from "..."`
      // resolve, even when the source module has no `default` export.
      //
      // For specifiers listed in PLUGIN_EXTERNAL_NAMED_EXPORTS (CJS
      // packages like react / react-dom / react/jsx-runtime whose names
      // Rollup's commonjs plugin can't statically synthesize), enumerate
      // each named export via property access on the namespace at module-
      // load time. `export * from` would silently drop those names
      // because Rollup sees only `default` exposed by the source module.
      //
      // For everything else (TS source modules, statically-readable CJS
      // like @epicgames/eds-react), `export * from` lets Rollup track the names
      // through the import graph.
      const namedExports = PLUGIN_EXTERNAL_NAMED_EXPORTS[specifier];
      if (namedExports && namedExports.length > 0) {
        const lines = [
          `import * as M from ${JSON.stringify(specifier)};`,
          `export default M;`,
        ];
        for (const name of namedExports) {
          lines.push(`export const ${name} = M.${name};`);
        }
        lines.push(``);
        return lines.join("\n");
      }
      return [
        `import * as M from ${JSON.stringify(specifier)};`,
        `export * from ${JSON.stringify(specifier)};`,
        `export default M;`,
        ``,
      ].join("\n");
    },

    transformIndexHtml: {
      order: "post",
      handler(html, ctx) {
        if (ctx.server) return html;
        if (!ctx.filename.endsWith("index.html")) return html;
        const bundle = ctx.bundle as unknown as Bundle | undefined;
        if (!bundle) return html;

        const { imports, missing, cssFiles } = buildImportMap({
          bundle,
          externals: PLUGIN_EXTERNALS,
        });

        // Every entry here was registered in rollupOptions.input, and an input
        // that cannot resolve fails the build long before this hook runs. So a
        // gap at this point is a chunk-naming divergence (manualChunks, a
        // custom chunkFileNames, or two inputs collapsing into one chunk) — a
        // build that succeeds while emitting an import map missing a key. That
        // surfaces as an unresolved bare specifier in a packaged build, where
        // the renderer console cannot be opened. Fail the build instead.
        if (missing.length > 0) {
          throw new Error(
            `[vite-plugin-importmap] no entry chunk emitted for: ${missing.join(", ")}. ` +
              `Plugin bundles import these as bare specifiers, so the packaged ` +
              `build would fail to resolve them at runtime.`
          );
        }

        // An import map is an inline script, so the page's script-src must
        // allow it by hash; the policy has no 'unsafe-inline'.
        const importMapJson = JSON.stringify({ imports });
        const htmlWithHash = addScriptSrcSources(html, [
          scriptHashSource(importMapJson),
        ]);

        const tags: HtmlTagDescriptor[] = [
          {
            tag: "script",
            attrs: { type: "importmap" },
            children: importMapJson,
            injectTo: "head-prepend",
          },
        ];

        // Link the CSS backing the plugin-deps / icon chunks. Without this,
        // EDS vanilla-extract CSS for the plugin pages' externalized imports
        // is emitted as orphaned assets and never <link>ed, so plugin pages
        // render unstyled in packaged builds (icons fall back to black,
        // buttons lose their EDS recipe classes). Appended to <head> so they
        // load alongside the host's own stylesheet links.
        //
        // Skip any CSS Vite already <link>ed itself: shared chunks (e.g.
        // Tag/Toggle CSS) are reachable from both the host's own imports and
        // the plugin-deps graph. Duplicate <link>s are harmless (the browser
        // dedupes by URL) but we filter them to keep the emitted HTML clean.
        const alreadyLinked = new Set<string>();
        const hrefRe = /<link[^>]+href=["']([^"']+\.css)["']/g;
        let m: RegExpExecArray | null;
        while ((m = hrefRe.exec(html)) !== null) {
          alreadyLinked.add(m[1]);
        }
        for (const href of cssFiles) {
          if (alreadyLinked.has(href)) continue;
          tags.push({
            tag: "link",
            attrs: { rel: "stylesheet", href },
            injectTo: "head",
          });
        }

        return { html: htmlWithHash, tags };
      },
    },
  };
}
