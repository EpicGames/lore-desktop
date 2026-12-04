// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { readFile } from "node:fs/promises";

import { protocol } from "electron";
import log from "electron-log";

import { mimeForPath } from "../../shared/pluginMime";
import { isGenerationSegment } from "../../shared/plugins/pluginUrlGeneration";
import {
  isRealPathInsideRoot,
  realpathWithVfsFallback,
  resolveInsideDirectory,
} from "../utils/resolveInsideDirectory";

const SCHEME = "urc-plugin";

// Must be called BEFORE app.ready. `standard: true` gives the scheme
// ES-module dynamic-import semantics that React.lazy(() => import(...)) needs
// in packaged builds. `corsEnabled: true` lets renderer-hosted plugin pages
// and plugin surfaces fetch plugin assets without CORS preflight errors; identity
// gating (pluginId lookup + realpath containment) lives in the handler, so
// this doesn't broaden the trust surface.
export function registerPluginProtocolScheme(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: SCHEME,
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        corsEnabled: true,
        bypassCSP: false,
      },
    },
  ]);
}

// Matched on the raw segment, so an encoded "g7" is read as a plugin id and
// fails the id lookup rather than being stripped.
function stripGenerationSegment(pathname: string): string {
  const firstSlash = pathname.indexOf("/");
  if (firstSlash > 0 && isGenerationSegment(pathname.slice(0, firstSlash))) {
    return pathname.slice(firstSlash + 1);
  }
  return pathname;
}

// Must be called AFTER app.ready. `getPluginResolvedPath` maps a pluginId to
// the plugin's resolved directory, or null if unknown.
export function initPluginProtocol(
  getPluginResolvedPath: (pluginId: string) => string | null
): void {
  protocol.handle(SCHEME, async (request) => {
    let pluginId = "";
    let relativePath = "";
    try {
      // URL format: urc-plugin://plugins/[g<N>/]<encodedPluginId>/<path>
      // The pluginId is the first path segment, not the hostname: scoped
      // names encode an "%2F" slash that WHATWG URL parsers reject inside a
      // hostname. The fixed "plugins" hostname is a sentinel we reject on
      // mismatch to keep the URL shape explicit.
      const url = new URL(request.url);
      if (url.hostname !== "plugins") {
        log.warn(
          `[plugin-protocol] 400 — expected hostname "plugins" but got "${url.hostname}" for URL ${request.url}`
        );
        return new Response("Bad Request", { status: 400 });
      }
      const pathname = stripGenerationSegment(url.pathname.replace(/^\//, ""));
      const firstSlash = pathname.indexOf("/");
      if (firstSlash < 0) {
        return new Response("Bad Request", { status: 400 });
      }
      pluginId = decodeURIComponent(pathname.slice(0, firstSlash));
      relativePath = decodeURIComponent(pathname.slice(firstSlash + 1));

      if (!pluginId || !relativePath) {
        return new Response("Bad Request", { status: 400 });
      }

      const pluginPath = getPluginResolvedPath(pluginId);
      if (!pluginPath) {
        log.warn(
          `[plugin-protocol] 404 — unknown plugin id="${pluginId}" path="${relativePath}"`
        );
        return new Response("Plugin not found", { status: 404 });
      }

      // Layer 1: lexical containment (rejects "../escape"). `new URL()`
      // already collapses "..", but this closes the case where a traversal
      // segment survives encoding.
      let target: string;
      try {
        // lexicalOnly: the realpath/symlink-escape check is Layer 2 below.
        target = await resolveInsideDirectory(pluginPath, relativePath, {
          lexicalOnly: true,
        });
      } catch {
        log.warn(
          `[plugin-protocol] 403 — traversal attempt id="${pluginId}" path="${relativePath}"`
        );
        return new Response("Forbidden", { status: 403 });
      }

      // Layer 2: symlink-escape defense. realpath resolves symlinks in both
      // the target AND the plugin root (else macOS's /var -> /private/var
      // makes every request look like an escape).
      let realRoot: string;
      try {
        realRoot = await realpathWithVfsFallback(pluginPath);
      } catch (e) {
        log.error(
          `[plugin-protocol] 500 — plugin root unresolvable id="${pluginId}": ${(e as Error).message}`
        );
        return new Response("Internal Server Error", { status: 500 });
      }

      let realTarget: string;
      try {
        realTarget = await realpathWithVfsFallback(target);
      } catch (e) {
        const code = (e as NodeJS.ErrnoException).code;
        if (code === "ENOENT" || code === "ENOTDIR") {
          log.warn(
            `[plugin-protocol] 404 — missing file id="${pluginId}" path="${relativePath}"`
          );
          return new Response("Not Found", { status: 404 });
        }
        throw e;
      }

      // Reconciled, not a plain isPathInside: realRoot/realTarget can differ
      // in form between the native and portable branches above (see
      // reconcileRealPaths).
      if (
        !(await isRealPathInsideRoot(pluginPath, realRoot, target, realTarget))
      ) {
        log.warn(
          `[plugin-protocol] 403 — symlink escape id="${pluginId}" path="${relativePath}" realpath="${realTarget}"`
        );
        return new Response("Forbidden", { status: 403 });
      }

      const buffer = await readFile(realTarget);
      return new Response(buffer, {
        status: 200,
        headers: {
          "Content-Type": mimeForPath(realTarget),
        },
      });
    } catch (error) {
      const err = error as NodeJS.ErrnoException;
      if (err.code === "ENOENT") {
        log.warn(
          `[plugin-protocol] 404 — missing file id="${pluginId}" path="${relativePath}"`
        );
        return new Response("Not Found", { status: 404 });
      }
      log.error(
        `[plugin-protocol] 500 — id="${pluginId}" path="${relativePath}": ${err.message}`
      );
      return new Response("Internal Server Error", { status: 500 });
    }
  });
}
