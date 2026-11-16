// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// MIME lookup for assets the main-process urc-plugin:// protocol handler
// serves.
//
// Deliberately narrow — unknown extensions fall back to octet-stream so
// browsers don't try to interpret unknown bytes. Browsers enforce strict
// MIME checking: stylesheets are rejected unless served as `text/css`, and
// HTML documents must be `text/html` for correct UTF-8 decoding.

import path from "node:path";

const MIME_BY_EXTENSION: Record<string, string> = {
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".map": "application/json",
  ".html": "text/html",
  ".htm": "text/html",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".json": "application/json",
  // WebAssembly.instantiateStreaming() rejects anything but application/wasm.
  ".wasm": "application/wasm",
};

export function mimeForPath(p: string): string {
  const ext = path.extname(p).toLowerCase();
  return MIME_BY_EXTENSION[ext] ?? "application/octet-stream";
}
