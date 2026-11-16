// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Compose a dynamic-import-friendly URL for a plugin surface's src file.
//
// In production the renderer loads via the `urc-plugin://` protocol handler
// (src/main/plugins/pluginProtocol.ts), which resolves pluginId + relative
// path against the plugin's on-disk directory with traversal defense. The
// scheme is registered `standard + secure` so Chromium accepts it as a valid
// ES-module specifier; bare-specifier imports inside the bundle resolve via
// an import map injected at the renderer's HTML build.
//
// In dev, the renderer is served over HTTP and Chromium refuses to resolve
// cross-scheme specifiers from an HTTP origin. Plugin surfaces load via
// dynamic `import()` through Vite's transform at `/@fs/<absolute-path>/`,
// which rewrites bare-specifier imports to pre-bundled URLs. React Fast
// Refresh is excluded for plugin `dist` bundles in electron.vite.config.ts:
// the refresh preamble's top-level `const inWebWorker` collides with the same
// identifier hoisted from an inlined dep (ulid) in a pre-built bundle. Import
// rewriting still applies (it's core Vite, not the react plugin).

import { getPluginPath } from "@renderer/plugins/pluginPathRegistry";
import { generationSegment } from "@shared/plugins/pluginUrlGeneration";

// Vite decodes /@fs/ URLs with decodeURI, which leaves reserved characters
// such as ":" encoded, so encodeURIComponent would break a Windows drive
// letter. encodeURI plus "#" and "?" keeps the URL faithful to the path;
// Vite still cannot serve a path containing "#" or "?", but the request
// now fails on that path instead of a truncated one.
function encodeFsPath(fsPath: string): string {
  return encodeURI(fsPath).replace(/[#?]/g, encodeURIComponent);
}

export function resolvePluginEntryUrl(
  pluginId: string,
  src: string,
  generation?: number
): string {
  const encodedId = encodeURIComponent(pluginId);
  const normalizedSrc = src.replace(/^\/+/, "");
  const hasGeneration = typeof generation === "number";
  if (import.meta.env.DEV) {
    const pluginPath = getPluginPath(pluginId);
    if (pluginPath) {
      const base = pluginPath.replace(/\/+$/, "");
      // /@fs/ paths are real filesystem paths, so the generation can only be
      // a query; chunks the entry imports keep their URL across generations,
      // and an unchanged chunk keeps its module state in dev.
      const cacheBust = hasGeneration ? `?v=${generation}` : "";
      return `/@fs/${encodeFsPath(`${base}/${normalizedSrc}`)}${cacheBust}`;
    }
    // Resolver not seeded yet — fall through to urc-plugin://, where the
    // import fails loudly and surfaces the timing bug rather than returning
    // a stale URL.
  }
  // Fixed "plugins" hostname; pluginId goes in the path so scoped names with
  // encoded slashes survive WHATWG URL parsing (which rejects "%2F" inside
  // hostnames). pluginProtocol.ts enforces the matching shape and strips the
  // generation segment.
  const generationPrefix = hasGeneration
    ? `${generationSegment(generation)}/`
    : "";
  return `urc-plugin://plugins/${generationPrefix}${encodedId}/${normalizedSrc}`;
}
