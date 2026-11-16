// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

export const decodeWithBom = (buffer: ArrayBuffer) => {
  const u8 = new Uint8Array(buffer);
  if (u8.length >= 2) {
    if (u8[0] === 0xff && u8[1] === 0xfe) {
      return new TextDecoder("utf-16le").decode(u8.subarray(2));
    }
    if (u8[0] === 0xfe && u8[1] === 0xff) {
      return new TextDecoder("utf-16be").decode(u8.subarray(2));
    }
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(u8);
};
