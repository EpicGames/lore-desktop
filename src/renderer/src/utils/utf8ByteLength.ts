// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Computes the UTF-8 byte length of a string by scanning code units without
// allocating an intermediate buffer. Used as a fallback for the conflict
// result file size when no save has happened yet (initial display).
// Equivalent to `new TextEncoder().encode(str).byteLength` but allocation-free.
export function utf8ByteLength(str: string): number {
  let len = 0;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    if (c < 0x80) {
      len += 1;
    } else if (c < 0x800) {
      len += 2;
    } else if (c >= 0xd800 && c <= 0xdbff) {
      // High surrogate of a surrogate pair — 4 bytes total, skip the low half.
      len += 4;
      i++;
    } else {
      len += 3;
    }
  }
  return len;
}
