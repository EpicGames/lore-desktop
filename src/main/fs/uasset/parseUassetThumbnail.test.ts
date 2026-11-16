// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { parseUassetThumbnail } from "./parseUassetThumbnail";
import {
  JPEG_BYTES,
  PNG_BYTES,
  toArrayBuffer,
  uassetHeader,
  withEmbeddedImage,
} from "./uassetFixtures";

describe("parseUassetThumbnail", () => {
  it("extracts an embedded PNG thumbnail", () => {
    const result = parseUassetThumbnail(
      withEmbeddedImage(uassetHeader(-9), PNG_BYTES)
    );
    expect(result?.mime).toBe("image/png");
    expect(result && [...result.data]).toEqual(PNG_BYTES);
  });

  it("extracts an embedded JPEG thumbnail", () => {
    const result = parseUassetThumbnail(
      withEmbeddedImage(uassetHeader(), JPEG_BYTES)
    );
    expect(result?.mime).toBe("image/jpeg");
    expect(result && [...result.data]).toEqual(JPEG_BYTES);
  });

  it("slices exactly ImageSize bytes, ignoring trailing data", () => {
    const result = parseUassetThumbnail(
      withEmbeddedImage(
        uassetHeader(),
        [...PNG_BYTES, 99, 99, 99],
        PNG_BYTES.length
      )
    );
    expect(result && [...result.data]).toEqual(PNG_BYTES);
  });

  it("returns null when no image is embedded", () => {
    const buf = toArrayBuffer(uassetHeader(), [10, 11, 12, 13, 14, 15, 16, 17]);
    expect(parseUassetThumbnail(buf)).toBeNull();
  });

  it("returns null when the magic is wrong", () => {
    const buf = withEmbeddedImage(uassetHeader(), PNG_BYTES);
    new Uint8Array(buf)[0] ^= 0xff;
    expect(parseUassetThumbnail(buf)).toBeNull();
  });

  it("returns null for versions outside the UE5 window", () => {
    for (const version of [-7, -13, 0, 5]) {
      expect(
        parseUassetThumbnail(
          withEmbeddedImage(uassetHeader(version), PNG_BYTES)
        )
      ).toBeNull();
    }
  });

  it("returns null for buffers smaller than the header", () => {
    expect(
      parseUassetThumbnail(new Uint8Array([1, 2, 3, 4]).buffer)
    ).toBeNull();
  });

  it("rejects a magic-byte match with a non-positive ImageSize", () => {
    expect(
      parseUassetThumbnail(withEmbeddedImage(uassetHeader(), PNG_BYTES, 0))
    ).toBeNull();
  });

  it("rejects a magic-byte match whose ImageSize overflows the buffer", () => {
    expect(
      parseUassetThumbnail(withEmbeddedImage(uassetHeader(), PNG_BYTES, 9999))
    ).toBeNull();
  });

  // file.content arrives as a Uint8Array over IPC, not an ArrayBuffer.
  it("accepts a Uint8Array input", () => {
    const buf = withEmbeddedImage(uassetHeader(-9), PNG_BYTES);
    const result = parseUassetThumbnail(new Uint8Array(buf));
    expect(result?.mime).toBe("image/png");
    expect(result && [...result.data]).toEqual(PNG_BYTES);
  });

  // A Node Buffer from a small file is a view into a pooled ArrayBuffer with a
  // nonzero byteOffset; the parser must honor the offset, not wrap the pool.
  it("accepts a Uint8Array view with a nonzero byteOffset", () => {
    const buf = withEmbeddedImage(uassetHeader(-9), PNG_BYTES);
    const src = new Uint8Array(buf);
    const pool = new Uint8Array(src.length + 16);
    pool.set(src, 8);
    const view = new Uint8Array(pool.buffer, 8, src.length);
    const result = parseUassetThumbnail(view);
    expect(result?.mime).toBe("image/png");
    expect(result && [...result.data]).toEqual(PNG_BYTES);
  });
});
