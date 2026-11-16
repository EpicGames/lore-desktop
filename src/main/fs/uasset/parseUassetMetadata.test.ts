// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { parseUassetMetadata } from "./parseUassetMetadata";
import { tagMap, toArrayBuffer, uassetHeader } from "./uassetFixtures";

describe("parseUassetMetadata", () => {
  it("parses an AssetRegistry tag map", () => {
    const buf = toArrayBuffer(
      uassetHeader(-9),
      tagMap([
        { key: "AssetClass", value: "Material" },
        { key: "Dimensions", value: "1024x1024" },
      ])
    );

    expect(parseUassetMetadata(buf)).toEqual([
      { key: "AssetClass", value: "Material" },
      { key: "Dimensions", value: "1024x1024" },
    ]);
  });

  it("decodes UTF-16 (negative-length) FString values", () => {
    const buf = toArrayBuffer(
      uassetHeader(),
      tagMap([
        { key: "Author", value: "Renée", utf16: true },
        { key: "Type", value: "ok" },
      ])
    );

    expect(parseUassetMetadata(buf)).toEqual([
      { key: "Author", value: "Renée" },
      { key: "Type", value: "ok" },
    ]);
  });

  it("truncates values longer than the cap with a marker", () => {
    const long = "a".repeat(600);
    const buf = toArrayBuffer(
      uassetHeader(),
      tagMap([
        { key: "Blob", value: long },
        { key: "X", value: "y" },
      ])
    );

    expect(parseUassetMetadata(buf)[0]).toEqual({
      key: "Blob",
      value: "a".repeat(512) + "…",
    });
  });

  it("dedupes repeated keys, keeping the first occurrence", () => {
    const buf = toArrayBuffer(
      uassetHeader(),
      tagMap([
        { key: "A", value: "1" },
        { key: "A", value: "2" },
        { key: "B", value: "3" },
      ])
    );

    expect(parseUassetMetadata(buf)).toEqual([
      { key: "A", value: "1" },
      { key: "B", value: "3" },
    ]);
  });

  it("accepts the UE5 legacy-version boundaries (-8 and -12)", () => {
    for (const version of [-8, -12]) {
      const buf = toArrayBuffer(
        uassetHeader(version),
        tagMap([
          { key: "A", value: "1" },
          { key: "B", value: "2" },
        ])
      );
      expect(parseUassetMetadata(buf)).toHaveLength(2);
    }
  });

  it("returns [] for versions outside the UE5 window", () => {
    for (const version of [-7, -13, 0, 5]) {
      const buf = toArrayBuffer(
        uassetHeader(version),
        tagMap([
          { key: "A", value: "1" },
          { key: "B", value: "2" },
        ])
      );
      expect(parseUassetMetadata(buf)).toEqual([]);
    }
  });

  it("returns [] when the magic is wrong", () => {
    const buf = toArrayBuffer(
      uassetHeader(),
      tagMap([
        { key: "A", value: "1" },
        { key: "B", value: "2" },
      ])
    );
    new Uint8Array(buf)[0] ^= 0xff;
    expect(parseUassetMetadata(buf)).toEqual([]);
  });

  it("returns [] for buffers smaller than the header", () => {
    expect(parseUassetMetadata(new Uint8Array([1, 2, 3, 4]).buffer)).toEqual(
      []
    );
  });

  it("ignores a tag map below the minimum count", () => {
    const buf = toArrayBuffer(
      uassetHeader(),
      tagMap([{ key: "Solo", value: "1" }])
    );
    expect(parseUassetMetadata(buf)).toEqual([]);
  });

  it("rejects a map with a non-printable value", () => {
    const buf = toArrayBuffer(
      uassetHeader(),
      tagMap([
        { key: "A", value: "\x01bad" },
        { key: "B", value: "ok" },
      ])
    );
    expect(parseUassetMetadata(buf)).toEqual([]);
  });

  it("rejects a map whose key is not a valid FName", () => {
    const buf = toArrayBuffer(
      uassetHeader(),
      tagMap([
        { key: "1bad", value: "x" },
        { key: "B", value: "ok" },
      ])
    );
    expect(parseUassetMetadata(buf)).toEqual([]);
  });

  // file.content arrives as a Uint8Array over IPC, not an ArrayBuffer.
  it("accepts a Uint8Array input", () => {
    const buf = toArrayBuffer(
      uassetHeader(-9),
      tagMap([
        { key: "AssetClass", value: "Material" },
        { key: "Dimensions", value: "1024x1024" },
      ])
    );
    expect(parseUassetMetadata(new Uint8Array(buf))).toEqual([
      { key: "AssetClass", value: "Material" },
      { key: "Dimensions", value: "1024x1024" },
    ]);
  });

  // A Node Buffer from a small file is a view into a pooled ArrayBuffer with a
  // nonzero byteOffset; the parser must honor the offset, not wrap the pool.
  it("accepts a Uint8Array view with a nonzero byteOffset", () => {
    const buf = toArrayBuffer(
      uassetHeader(-9),
      tagMap([
        { key: "AssetClass", value: "Material" },
        { key: "Dimensions", value: "1024x1024" },
      ])
    );
    const src = new Uint8Array(buf);
    const pool = new Uint8Array(src.length + 16);
    pool.set(src, 8);
    const view = new Uint8Array(pool.buffer, 8, src.length);
    expect(parseUassetMetadata(view)).toEqual([
      { key: "AssetClass", value: "Material" },
      { key: "Dimensions", value: "1024x1024" },
    ]);
  });
});
