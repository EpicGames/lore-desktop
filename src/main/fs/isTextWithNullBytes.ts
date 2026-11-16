// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// NUL bytes alone trip isbinaryfile, but text with NUL padding is still text.
// An all-NUL buffer stays binary.
export const isTextWithNullBytes = (buf: Uint8Array) => {
  let nullBytes = 0;

  for (let i = 0; i < buf.length; i += 1) {
    const b = buf[i];
    if (b === 0) {
      nullBytes += 1;
      continue;
    }
    const isTextByte =
      b === 0x09 || b === 0x0a || b === 0x0d || (b >= 0x20 && b !== 0x7f);
    if (!isTextByte) return false;
  }

  return nullBytes > 0 && nullBytes < buf.length;
};
