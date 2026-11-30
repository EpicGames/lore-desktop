// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { open, readFile, stat } from "fs/promises";
import path from "path";

import {
  PREVIEWABLE_BINARY_EXTENSIONS,
  TEXT_PREVIEW_MAX_BYTES,
} from "@shared/fs";
import { isBinaryFileSync } from "isbinaryfile";

import { isTextWithNullBytes } from "./isTextWithNullBytes";
import {
  readUassetPreview,
  uassetPreviewGeneration,
} from "./uasset/uassetPreview";

const SCAN_CHUNK_BYTES = 64 * 1024;
// isbinaryfile only inspects the first 512 bytes of the buffer it is given
// (plus 3 as lookahead for a UTF-8 sequence on that edge), so each chunk is
// scanned in windows of that size rather than handed over whole.
const SCAN_WINDOW_BYTES = 512;
const UTF8_BOUNDARY_RESERVE = 3;
const EMPTY_CONTENT = new ArrayBuffer(0);

// Scans to the first binary window rather than probing the head: a text header
// would hide the rest, and a file that scans clean is read in full anyway, or
// is over the preview limit and scanned up to it.
async function detectIsBinary(fullPath: string, size: number) {
  const readLength = SCAN_CHUNK_BYTES + UTF8_BOUNDARY_RESERVE;
  const buffer = Buffer.alloc(readLength);
  const handle = await open(fullPath, "r");
  try {
    let offset = 0;
    while (offset < size) {
      const { bytesRead } = await handle.read(buffer, 0, readLength, offset);
      if (bytesRead === 0) break;

      const scanEnd = Math.min(bytesRead, SCAN_CHUNK_BYTES);
      // A NUL run can fill a whole 512-byte window (trailing padding), which is
      // indistinguishable from an all-NUL file in isolation; judge it against
      // the chunk so surrounding text counts as context.
      const chunk = buffer.subarray(0, bytesRead);
      if (!isTextWithNullBytes(chunk)) {
        for (let start = 0; start < scanEnd; start += SCAN_WINDOW_BYTES) {
          const end = Math.min(
            start + SCAN_WINDOW_BYTES + UTF8_BOUNDARY_RESERVE,
            bytesRead
          );
          const window = buffer.subarray(start, end);
          if (isBinaryFileSync(window)) return true;
        }
      }

      offset += SCAN_CHUNK_BYTES;
    }
  } finally {
    await handle.close();
  }

  return false;
}

// Binaries return size only, skipping the content read + IPC clone that froze
// the app on large files; .uasset/.umap add a preview parsed off-thread here.
export async function readFileForRenderer(
  fullPath: string,
  // Conflict backups and temp files are always read whole: resolving a
  // conflict needs the content.
  options: { previewLimit?: boolean } = {}
) {
  const generation = uassetPreviewGeneration();
  const stats = await stat(fullPath);
  const isOverPreviewLimit =
    !!options.previewLimit && stats.size > TEXT_PREVIEW_MAX_BYTES;
  const isBinary =
    stats.size > 0
      ? await detectIsBinary(
          fullPath,
          isOverPreviewLimit ? TEXT_PREVIEW_MAX_BYTES : stats.size
        )
      : false;

  // Strip the ~base/~mine/~theirs conflict suffix so the real extension is read.
  const ext = path
    .extname(fullPath.replace(/~(?:base|mine|theirs)$/, ""))
    .slice(1)
    .toLowerCase();
  if (isBinary) {
    return {
      content: EMPTY_CONTENT,
      byteLength: stats.size,
      size: stats.size,
      isBinary: true,
      ...(PREVIEWABLE_BINARY_EXTENSIONS.has(ext) && {
        uassetPreview: await readUassetPreview(fullPath, generation),
      }),
    };
  }
  if (isOverPreviewLimit) {
    return {
      content: EMPTY_CONTENT,
      byteLength: stats.size,
      size: stats.size,
      isBinary: true,
      isTooLargeToPreview: true,
    };
  }

  const content = await readFile(fullPath);
  return {
    content,
    byteLength: content.byteLength,
    size: stats.size,
    isBinary,
  };
}
