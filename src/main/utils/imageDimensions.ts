// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Reads the pixel size an image declares in its header, without decoding it,
// so a preview can refuse a decompression bomb (a small file that decodes to
// gigabytes) before the browser's decoder sees it. Formats not recognised here
// return null and are bounded by byte limits alone.

export interface ImageDimensions {
  width: number;
  height: number;
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function startsWith(bytes: Uint8Array, prefix: readonly number[]): boolean {
  return prefix.every((value, index) => bytes[index] === value);
}

function ascii(bytes: Uint8Array, start: number, length: number): string {
  return String.fromCharCode(...bytes.subarray(start, start + length));
}

function png(view: DataView, bytes: Uint8Array): ImageDimensions | null {
  if (bytes.length < 24 || !startsWith(bytes, PNG_SIGNATURE)) return null;
  if (ascii(bytes, 12, 4) !== "IHDR") return null;
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

function gif(view: DataView, bytes: Uint8Array): ImageDimensions | null {
  if (bytes.length < 10 || !ascii(bytes, 0, 4).startsWith("GIF8")) return null;
  return { width: view.getUint16(6, true), height: view.getUint16(8, true) };
}

function bmp(view: DataView, bytes: Uint8Array): ImageDimensions | null {
  if (bytes.length < 26 || ascii(bytes, 0, 2) !== "BM") return null;
  // Negative height means a top-down bitmap; the size is the same.
  return {
    width: Math.abs(view.getInt32(18, true)),
    height: Math.abs(view.getInt32(22, true)),
  };
}

function webp(view: DataView, bytes: Uint8Array): ImageDimensions | null {
  if (bytes.length < 30) return null;
  if (ascii(bytes, 0, 4) !== "RIFF" || ascii(bytes, 8, 4) !== "WEBP") {
    return null;
  }
  const chunk = ascii(bytes, 12, 4);
  if (chunk === "VP8X") {
    const width = 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16));
    const height = 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16));
    return { width, height };
  }
  if (chunk === "VP8L") {
    const bits = view.getUint32(21, true);
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
  }
  if (chunk === "VP8 ") {
    return {
      width: view.getUint16(26, true) & 0x3fff,
      height: view.getUint16(28, true) & 0x3fff,
    };
  }
  return null;
}

// Start-of-frame markers carry the size; DHT (C4), JPG (C8) and DAC (CC) share
// the C0-CF range but do not.
const isStartOfFrame = (marker: number): boolean =>
  marker >= 0xc0 &&
  marker <= 0xcf &&
  marker !== 0xc4 &&
  marker !== 0xc8 &&
  marker !== 0xcc;

function jpeg(view: DataView, bytes: Uint8Array): ImageDimensions | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 9 <= bytes.length) {
    if (bytes[offset] !== 0xff) return null;
    const marker = bytes[offset + 1];
    if (marker === 0xff) {
      offset += 1;
      continue;
    }
    if (isStartOfFrame(marker)) {
      return {
        height: view.getUint16(offset + 5),
        width: view.getUint16(offset + 7),
      };
    }
    const length = view.getUint16(offset + 2);
    if (length < 2) return null;
    offset += 2 + length;
  }
  return null;
}

export function readImageDimensions(input: Uint8Array): ImageDimensions | null {
  const view = new DataView(input.buffer, input.byteOffset, input.byteLength);
  for (const reader of [png, jpeg, gif, webp, bmp]) {
    const dimensions = reader(view, input);
    if (dimensions) return dimensions;
  }
  return null;
}

// True when the header declares more than maxPixels, or a side longer than
// maxSide. Unrecognised formats pass: their byte limit still applies.
export function exceedsImageLimits(
  input: Uint8Array,
  limits: { maxSide: number; maxPixels: number }
): boolean {
  const dimensions = readImageDimensions(input);
  if (!dimensions) return false;
  const { width, height } = dimensions;
  return (
    width > limits.maxSide ||
    height > limits.maxSide ||
    width * height > limits.maxPixels
  );
}
