// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createWriteStream, mkdirSync } from "fs";
import path from "path";
import { Transform } from "stream";
import { pipeline } from "stream/promises";

import yauzl from "yauzl";

import { isPathInside } from "../../utils/resolveInsideDirectory";

import type { Entry, ZipFile } from "yauzl";

export interface ExtractLimits {
  maxTotalBytes: number;
  maxEntries: number;
}

export const DEFAULT_EXTRACT_LIMITS: ExtractLimits = {
  maxTotalBytes: 100 * 1024 * 1024,
  maxEntries: 5000,
};

// yauzl refuses traversal and absolute names itself, while reading the central
// directory — before the entry ever reaches us. Restate those three failures in
// our own words rather than leaking "absolute path: /etc/x" to the user.
const YAUZL_UNSAFE_NAME =
  /^(?:invalid characters in fileName|absolute path|invalid relative path): /;

// Unpacks a plugin zip into an empty directory the caller owns and cleans up.
// A zip is attacker-controlled, so anything suspicious rejects the whole
// archive rather than being sanitized: a clamped path is indistinguishable
// from a legitimate one on disk. Every header is validated (name, symlink bit,
// declared size) before the first byte is written, so a bad entry leaves
// destDir untouched; only a header lying about its size can fail mid-write.
export async function extractZip(
  file: string,
  destDir: string,
  limits: ExtractLimits = DEFAULT_EXTRACT_LIMITS,
  onProgress?: (percent: number) => void
): Promise<void> {
  const root = path.resolve(destDir);
  const zipfile = await yauzl.openPromise(file, {
    lazyEntries: true,
    autoClose: false,
  });

  try {
    const { entries, declaredTotal } = await validateEntries(
      zipfile,
      root,
      limits
    );

    // Keyed by zip-derived paths, so no prototype to collide with.
    const createdDirs: Record<string, true> = Object.create(null);
    let bytesWritten = 0;
    for (const { entry, target } of entries) {
      if (entry.fileName.endsWith("/")) {
        ensureDir(target, createdDirs);
      } else {
        ensureDir(path.dirname(target), createdDirs);
        await writeEntry(zipfile, entry, target, limits);
        bytesWritten += entry.uncompressedSize;
      }
      onProgress?.(percentOf(bytesWritten, declaredTotal));
    }
  } finally {
    zipfile.close();
  }
}

function percentOf(written: number, total: number): number {
  if (total === 0) return 100;
  return Math.min(100, Math.floor((written / total) * 100));
}

async function validateEntries(
  zipfile: ZipFile,
  root: string,
  limits: ExtractLimits
): Promise<{
  entries: { entry: Entry; target: string }[];
  declaredTotal: number;
}> {
  // The central directory carries the count, so an archive with too many
  // members is rejected before its entries are even walked.
  if (zipfile.entryCount > limits.maxEntries) {
    throw new Error(
      `Plugin zip has too many files (${zipfile.entryCount} > ${limits.maxEntries})`
    );
  }

  const entries: { entry: Entry; target: string }[] = [];
  let declaredTotal = 0;
  try {
    for await (const entry of zipfile.eachEntry()) {
      const name = safeEntryName(entry.fileName, root);
      rejectSymlink(entry);
      if (!name.endsWith("/")) {
        declaredTotal += entry.uncompressedSize;
        if (declaredTotal > limits.maxTotalBytes) {
          throw new Error(tooLargeMessage(limits));
        }
      }
      entries.push({ entry, target: path.resolve(root, name) });
    }
  } catch (e) {
    const message = (e as Error).message ?? "";
    const prefix = YAUZL_UNSAFE_NAME.exec(message);
    if (prefix) {
      throw new Error(unsafePathMessage(message.slice(prefix[0].length)));
    }
    throw e;
  }
  return { entries, declaredTotal };
}

// destDir starts empty and symlink entries are rejected, so no entry can plant
// a link for a later entry to escape through: a lexical check against the root
// is sufficient, no realpath needed.
function safeEntryName(fileName: string, root: string): string {
  // The zip format stores "/" as the separator, so a backslash is a Windows
  // separator in practice (yauzl normalizes it the same way).
  const name = fileName.replace(/\\/g, "/");
  const unsafe =
    name.length === 0 ||
    fileName.includes("\0") ||
    name.startsWith("/") ||
    /^[A-Za-z]:/.test(name) ||
    name.split("/").includes("..") ||
    !isPathInside(root, path.resolve(root, path.normalize(name)));
  if (unsafe) {
    throw new Error(unsafePathMessage(fileName));
  }
  return name;
}

// For zips made on unix the high 16 bits of externalFileAttributes hold the
// mode; S_IFLNK there means the entry body is a link target, not file content.
function rejectSymlink(entry: Entry): void {
  if (((entry.externalFileAttributes >>> 16) & 0o170000) === 0o120000) {
    throw new Error(`Plugin zip contains a symlink: ${entry.fileName}`);
  }
}

async function writeEntry(
  zipfile: ZipFile,
  entry: Entry,
  target: string,
  limits: ExtractLimits
): Promise<void> {
  const source = await zipfile.openReadStreamPromise(entry);

  // A central-directory header that under-declares its entry is the classic
  // decompression-bomb vector: stop at the declared size rather than trusting
  // the stream to end.
  let seen = 0;
  const counter = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      seen += chunk.length;
      if (seen > entry.uncompressedSize) {
        callback(new Error(tooLargeMessage(limits)));
        return;
      }
      callback(null, chunk);
    },
  });

  try {
    await pipeline(source, counter, createWriteStream(target));
  } catch (e) {
    // yauzl's own size assertion can trip first; its wording is internal.
    const message = (e as Error).message ?? "";
    if (seen > entry.uncompressedSize || message.includes("too many bytes")) {
      throw new Error(tooLargeMessage(limits));
    }
    throw e;
  }
}

function ensureDir(dir: string, created: Record<string, true>): void {
  if (created[dir]) return;
  mkdirSync(dir, { recursive: true });
  created[dir] = true;
}

function unsafePathMessage(name: string): string {
  return `Plugin zip contains an unsafe path: ${name}`;
}

function tooLargeMessage(limits: ExtractLimits): string {
  return `Plugin zip is too large to unpack (limit ${describeLimit(limits.maxTotalBytes)})`;
}

// Tests lower the cap to a few KB; reporting "100 MB" there would be a lie.
function describeLimit(bytes: number): string {
  const megabytes = bytes / (1024 * 1024);
  if (megabytes < 1) return `${bytes} bytes`;
  return `${Number.isInteger(megabytes) ? megabytes : megabytes.toFixed(1)} MB`;
}
