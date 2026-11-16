// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { randomUUID } from "crypto";
import { mkdir, unlink, writeFile } from "fs/promises";
import os from "os";
import path from "path";

import { MAX_VIEW_FILE_BYTES, MAX_VIEW_RULES } from "@shared/viewFileRules";

export { MAX_VIEW_FILE_BYTES, MAX_VIEW_RULES };

// Outside the working tree (not inside any repository): a file inside the
// tree would be part of the change the sync/clone carries, defeating the
// view it describes.
async function viewFilesTempDir(): Promise<string> {
  const dir = path.join(os.tmpdir(), "lore-desktop-view-files");
  await mkdir(dir, { recursive: true });
  return dir;
}

// Writes renderer-supplied view rules to a throwaway file for Lore to read
// as `view`. Caller deletes it via cleanupViewFile once the command ends.
export async function writeViewFile(rules: readonly string[]): Promise<string> {
  if (rules.length > MAX_VIEW_RULES) {
    throw new Error(
      `View has ${rules.length} rules, over the ${MAX_VIEW_RULES} limit`
    );
  }

  const content = rules.join("\n");
  // A NUL has no valid meaning in a view-file line, and some readers treat
  // it as a line terminator, silently truncating every rule after it.
  if (content.includes("\0")) {
    throw new Error("View rules must not contain a NUL byte");
  }

  const byteLength = Buffer.byteLength(content, "utf8");
  if (byteLength > MAX_VIEW_FILE_BYTES) {
    throw new Error(
      `View file would be ${byteLength} bytes, over the ${MAX_VIEW_FILE_BYTES}-byte limit`
    );
  }

  const dir = await viewFilesTempDir();
  const filePath = path.join(dir, `${randomUUID()}.view`);
  await writeFile(filePath, content, "utf8");
  return filePath;
}

// Best-effort: a file already gone (never written, or already cleaned up)
// isn't an error worth surfacing over the command's own result.
export async function cleanupViewFile(
  filePath: string | undefined
): Promise<void> {
  if (!filePath) return;
  try {
    await unlink(filePath);
  } catch {
    // Ignore.
  }
}
