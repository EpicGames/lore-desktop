// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { open } from "fs/promises";

// The first maxBytes of a file, or all of it when shorter, without reading
// the rest.
export async function readFileHead(
  fullPath: string,
  maxBytes: number
): Promise<Buffer> {
  const handle = await open(fullPath, "r");
  try {
    const { size } = await handle.stat();
    const length = Math.min(size, maxBytes);
    const buffer = Buffer.alloc(length);
    const { bytesRead } = await handle.read(buffer, 0, length, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}
