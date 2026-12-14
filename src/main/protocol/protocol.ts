// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { constants as fsConstants } from "node:fs";
import { open, stat } from "node:fs/promises";
import path from "node:path";

import { protocol } from "electron";
import log from "electron-log";

import { exceedsImageLimits } from "../utils/imageDimensions";
import { resolveRepositoryContentPath } from "../utils/repositoryMetadataPath";
import {
  isRealPathInsideRoot,
  realpathRootCached,
  realpathWithVfsFallback,
} from "../utils/resolveInsideDirectory";

import type { Stats } from "node:fs";
import type { FileHandle } from "node:fs/promises";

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

// The whole file is buffered in main and then decoded by the renderer, so both
// the bytes and the declared pixels are bounded before either happens. Sized so
// an 8K texture (a large PNG of one can pass 64 MiB) still previews.
export const MAX_IMAGE_PREVIEW_BYTES = 256 * 1024 * 1024;
export const IMAGE_PREVIEW_LIMITS = { maxSide: 16384, maxPixels: 8192 * 8192 };

// O_NONBLOCK: opening a FIFO for reading would otherwise wait for a writer.
// Windows does not define it. Symlinks are followed on purpose: an in-repo
// link to an in-repo image is a valid preview, and the re-identification in
// openInsideRepository rejects anything else.
const IMAGE_OPEN_FLAGS = fsConstants.O_RDONLY | (fsConstants.O_NONBLOCK ?? 0);

const tooLarge = () =>
  new Response("Image too large to preview", { status: 413 });
const notFound = () => new Response("Not Found", { status: 404 });

// A folder or link can be swapped between resolveInsideDirectory and the open,
// so the opened file must still be the one the checked path resolves to inside
// the repository. Returns null when it is not.
async function openInsideRepository(
  repositoryPath: string,
  fullPath: string
): Promise<FileHandle | null> {
  const handle = await open(fullPath, IMAGE_OPEN_FLAGS);
  try {
    const opened = await handle.stat();
    const realTarget = await realpathWithVfsFallback(fullPath);
    const realRoot = await realpathRootCached(repositoryPath);
    const current = await stat(realTarget);
    // Some Windows filesystems report no file index (ino 0); containment is
    // then the only check available.
    const hasFileIdentity = !(opened.ino === 0 && current.ino === 0);
    const isSameFile =
      !hasFileIdentity ||
      (current.dev === opened.dev && current.ino === opened.ino);
    if (
      opened.isFile() &&
      (await isRealPathInsideRoot(
        repositoryPath,
        realRoot,
        fullPath,
        realTarget
      )) &&
      isSameFile
    ) {
      return handle;
    }
  } catch (error) {
    await handle.close();
    throw error;
  }
  await handle.close();
  return null;
}

// One byte past the size fstat reported, so a file that grew after the size
// check reads as overflow instead of being buffered without bound.
async function readUpTo(
  handle: FileHandle,
  size: number
): Promise<Buffer<ArrayBuffer>> {
  const buffer = Buffer.alloc(size + 1);
  let total = 0;
  while (total < buffer.byteLength) {
    const { bytesRead } = await handle.read(
      buffer,
      total,
      buffer.byteLength - total,
      total
    );
    if (bytesRead === 0) break;
    total += bytesRead;
  }
  return buffer.subarray(0, total);
}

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
      // The path is UTF-8 bytes (see buildImageProtocolUrl.ts); ASCII decodes unchanged.
      const relativePath = Buffer.from(base64, "base64").toString("utf8");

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
      // logo.png -> /etc/passwd) can't redirect the read below outside the repo.
      const fullPath = await resolveRepositoryContentPath(
        repositoryPath,
        targetRelativePath
      );

      // Size check and read go through one descriptor: a path-based read after
      // stat could buffer a file replaced or grown in between.
      const handle = await openInsideRepository(repositoryPath, fullPath);
      if (!handle) return notFound();
      let stats: Stats;
      let buffer: Buffer<ArrayBuffer>;
      try {
        stats = await handle.stat();
        if (stats.size > MAX_IMAGE_PREVIEW_BYTES) return tooLarge();
        buffer = await readUpTo(handle, stats.size);
      } finally {
        await handle.close();
      }
      if (buffer.byteLength > stats.size) return tooLarge();
      if (exceedsImageLimits(buffer, IMAGE_PREVIEW_LIMITS)) return tooLarge();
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
          error.message.includes("repository metadata") ||
          error.message.includes("ENOENT"))
      ) {
        return notFound();
      }
      log.error("Protocol handler error:", error);
      return new Response("Internal Server Error", { status: 500 });
    }
  });
}

export function shutdownProtocolHandlers() {
  // No-op
}
