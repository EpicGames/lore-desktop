// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { exceedsImageLimits, readImageDimensions } from "./imageDimensions";

function pngHeader(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(33);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  const view = new DataView(bytes.buffer);
  view.setUint32(8, 13);
  bytes.set([0x49, 0x48, 0x44, 0x52], 12);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return bytes;
}

function gifHeader(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(13);
  bytes.set(new TextEncoder().encode("GIF89a"), 0);
  const view = new DataView(bytes.buffer);
  view.setUint16(6, width, true);
  view.setUint16(8, height, true);
  return bytes;
}

function bmpHeader(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(54);
  bytes.set([0x42, 0x4d], 0);
  const view = new DataView(bytes.buffer);
  view.setInt32(18, width, true);
  view.setInt32(22, height, true);
  return bytes;
}

function jpegHeader(width: number, height: number): Uint8Array {
  // SOI, an APP0 segment to skip, then SOF0 with the size.
  const app0 = [0xff, 0xe0, 0x00, 0x04, 0x00, 0x00];
  const sof0 = [
    0xff,
    0xc0,
    0x00,
    0x11,
    0x08,
    height >> 8,
    height & 0xff,
    width >> 8,
    width & 0xff,
    0x03,
  ];
  return new Uint8Array([0xff, 0xd8, ...app0, ...sof0, 0, 0, 0, 0]);
}

function webpVp8xHeader(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(30);
  const text = new TextEncoder();
  bytes.set(text.encode("RIFF"), 0);
  bytes.set(text.encode("WEBP"), 8);
  bytes.set(text.encode("VP8X"), 12);
  const w = width - 1;
  const h = height - 1;
  bytes.set([w & 0xff, (w >> 8) & 0xff, (w >> 16) & 0xff], 24);
  bytes.set([h & 0xff, (h >> 8) & 0xff, (h >> 16) & 0xff], 27);
  return bytes;
}

describe("readImageDimensions", () => {
  it.each([
    ["PNG", pngHeader(640, 480)],
    ["JPEG", jpegHeader(640, 480)],
    ["GIF", gifHeader(640, 480)],
    ["BMP", bmpHeader(640, -480)],
    ["WebP", webpVp8xHeader(640, 480)],
  ])("reads a %s header", (_label, bytes) => {
    expect(readImageDimensions(bytes)).toEqual({ width: 640, height: 480 });
  });

  it.each([
    ["an unknown format", new TextEncoder().encode("<svg></svg>")],
    ["a truncated PNG", pngHeader(1, 1).subarray(0, 20)],
    ["an empty buffer", new Uint8Array(0)],
  ])("returns null for %s", (_label, bytes) => {
    expect(readImageDimensions(bytes)).toBeNull();
  });

  it("reads a header from a view with a non-zero offset", () => {
    const backing = new Uint8Array(40);
    backing.set(pngHeader(10, 20), 7);

    expect(readImageDimensions(backing.subarray(7))).toEqual({
      width: 10,
      height: 20,
    });
  });
});

describe("exceedsImageLimits", () => {
  const limits = { maxSide: 1000, maxPixels: 500_000 };

  it.each([
    ["within limits", pngHeader(700, 700), false],
    ["a side too long", pngHeader(1001, 1), true],
    ["too many pixels", pngHeader(800, 800), true],
    ["a decompression bomb", pngHeader(65535, 65535), true],
    ["an unknown format", new Uint8Array([1, 2, 3]), false],
  ])("%s", (_label, bytes, expected) => {
    expect(exceedsImageLimits(bytes, limits)).toBe(expected);
  });
});
