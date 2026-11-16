// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { readFile, stat } from "node:fs/promises";
import path from "node:path";

import { protocol } from "electron";
import log from "electron-log";

import { resolveInsideDirectory } from "../utils/resolveInsideDirectory";

const MIME_TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  svg: "image/svg+xml",
  webp: "image/webp",
  bmp: "image/bmp",
  ico: "image/x-icon",
};

// Must be called BEFORE app.ready (at module top-level scope).
// Registers the lore-file scheme as privileged.
export function registerLoreFileScheme() {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: "lore-file",
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        corsEnabled: false,
        bypassCSP: false,
      },
    },
  ]);
}

// Must be called AFTER app.ready (inside whenReady callback).
// Registers the protocol handler.
export function initProtocolHandlers(getRepositoryPath: () => string) {
  protocol.handle("lore-file", async (request) => {
    try {
      const url = new URL(request.url);
      // URL format: lore-file://image/<base64url-encoded-path>?variant=theirs
      const encodedPath = url.pathname.replace(/^\//, "");

      if (!encodedPath) {
        return new Response("Bad Request: missing path", { status: 400 });
      }

      // Decode base64url to get the relative file path
      const base64 = encodedPath.replace(/-/g, "+").replace(/_/g, "/");
      const relativePath = atob(base64);

      const repositoryPath = getRepositoryPath();
      if (!repositoryPath) {
        return new Response("No repository loaded", { status: 503 });
      }

      // Build full path with optional conflict variant suffix
      const variant = url.searchParams.get("variant");
      const validVariants = ["theirs", "mine", "base"];
      const suffix =
        variant && validVariants.includes(variant) ? `~${variant}` : "";
      const targetRelativePath = relativePath + suffix;

      // CRITICAL: realpath check (default) so a committed in-repo symlink (e.g.
      // logo.png -> /etc/passwd) can't redirect the readFile/stat below outside
      // the repo.
      const fullPath = await resolveInsideDirectory(
        repositoryPath,
        targetRelativePath
      );

      const [buffer, stats] = await Promise.all([
        readFile(fullPath),
        stat(fullPath),
      ]);
      const ext = path.extname(fullPath).slice(1).toLowerCase();
      const mimeType = MIME_TYPES[ext] || "application/octet-stream";

      // Use file mtime as ETag for cache validation
      const etag = `"${stats.mtimeMs.toString(36)}-${stats.size.toString(36)}"`;

      return new Response(buffer, {
        status: 200,
        headers: {
          "Content-Type": mimeType,
          "Content-Length": String(buffer.byteLength),
          "Cache-Control": "private, max-age=300",
          ETag: etag,
        },
      });
    } catch (error) {
      if (
        error instanceof Error &&
        (error.message.includes("Path escapes") ||
          error.message.includes("ENOENT"))
      ) {
        return new Response("Not Found", { status: 404 });
      }
      log.error("Protocol handler error:", error);
      return new Response("Internal Server Error", { status: 500 });
    }
  });
}

export function shutdownProtocolHandlers() {
  // No-op
}
