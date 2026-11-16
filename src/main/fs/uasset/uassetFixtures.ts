// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Test-only builders that synthesize minimal UE5 .uasset byte buffers for the
// parseUassetMetadata / parseUassetThumbnail parsers. The layout deliberately
// mirrors only what those parsers scan for (magic + legacy version, then an
// AssetRegistry tag map or an int32-prefixed embedded image) — see the parser
// files for the real-format notes.

const UASSET_MAGIC = 0x9e2a83c1;

const int32 = (n: number): number[] => {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setInt32(0, n, true);
  return [...b];
};

const uint32 = (n: number): number[] => {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, n, true);
  return [...b];
};

// 8-byte uasset header: magic + legacy version (the UE5 window is -8..-12).
export const uassetHeader = (legacyVersion = -9): number[] => [
  ...uint32(UASSET_MAGIC),
  ...int32(legacyVersion),
];

// FString: int32 length (char count incl. null terminator) + UTF-8 bytes + null.
export const fstringUtf8 = (s: string): number[] => {
  const bytes = [...new TextEncoder().encode(s), 0];
  return [...int32(bytes.length), ...bytes];
};

// FString with negative length = UTF-16LE (char count incl. null terminator).
export const fstringUtf16 = (s: string): number[] => {
  const units: number[] = [];
  for (let i = 0; i < s.length; i++) units.push(s.charCodeAt(i));
  units.push(0);
  const bytes: number[] = [];
  for (const u of units) bytes.push(u & 0xff, (u >> 8) & 0xff);
  return [...int32(-units.length), ...bytes];
};

export interface FixtureTag {
  key: string;
  value: string;
  // Encode the value as UTF-16LE instead of UTF-8.
  utf16?: boolean;
}

// AssetRegistry tag map: int32 count, then count Key/Value FString pairs.
export const tagMap = (tags: FixtureTag[]): number[] => {
  const out = [...int32(tags.length)];
  for (const t of tags) {
    out.push(...fstringUtf8(t.key));
    out.push(...(t.utf16 ? fstringUtf16(t.value) : fstringUtf8(t.value)));
  }
  return out;
};

export const toArrayBuffer = (...parts: number[][]): ArrayBuffer =>
  new Uint8Array(parts.flat()).buffer;

export const PNG_BYTES = [
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4,
];
export const JPEG_BYTES = [0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4];

// Lays out an embedded thumbnail as [header][int32 ImageSize][image bytes].
// imageSize defaults to the real image length; override it to exercise the
// non-positive / overflow rejection paths.
export const withEmbeddedImage = (
  header: number[],
  image: number[],
  imageSize: number = image.length
): ArrayBuffer => toArrayBuffer(header, int32(imageSize), image);
