// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Scans a UE .uasset/.umap for the AssetRegistry tag map (int32 count + inline
// FString key/value pairs), skipping the type-specific header; returns [] and
// never throws.

import { toUassetBufferView } from "./uassetBufferView";

import type { UassetMetadataTag } from "@shared/fs";

const UASSET_MAGIC = 0x9e2a83c1;
// Same UE5 window as parseUassetThumbnail.
const LEGACY_VERSION_UE5_MAX = -8;
const LEGACY_VERSION_UE5_MIN = -12;

// Reads are clamped to the buffer; these bounds only reject absurd lengths/counts.
const MAX_FSTRING_BYTES = 1 << 20;
const MIN_TAGS = 2;
const MAX_TAGS = 256;
const MAX_KEY_CHARS = 64;
// Longer values are serialized blobs, not summary metadata. Truncate + mark
// rather than drop, so a long-value change doesn't read as unchanged/removed.
const MAX_VALUE_CHARS = 512;
const TRUNCATION_MARKER = "…";

const truncateValue = (value: string): string =>
  value.length > MAX_VALUE_CHARS
    ? value.slice(0, MAX_VALUE_CHARS) + TRUNCATION_MARKER
    : value;

interface FStringRead {
  value: string;
  next: number;
}

// FString = int32 length + bytes (negative length = UTF-16); null on any bad length.
const readFString = (
  bytes: Uint8Array,
  view: DataView,
  pos: number
): FStringRead | null => {
  if (pos < 0 || pos + 4 > bytes.length) {
    return null;
  }
  const length = view.getInt32(pos, true);
  if (length === 0) {
    return { value: "", next: pos + 4 };
  }
  const isUtf16 = length < 0;
  const units = Math.abs(length);
  if (units > MAX_FSTRING_BYTES) {
    return null;
  }
  const byteLength = isUtf16 ? units * 2 : units;
  const end = pos + 4 + byteLength;
  if (end > bytes.length) {
    return null;
  }
  const slice = bytes.subarray(pos + 4, end);
  const value = new TextDecoder(isUtf16 ? "utf-16le" : "utf-8").decode(slice);
  return { value: value.replace(/\0+$/, ""), next: end };
};

const isPrintable = (value: string): boolean => {
  for (let i = 0; i < value.length; i++) {
    if (value.charCodeAt(i) < 0x20) {
      return false;
    }
  }
  return true;
};

// AssetRegistry tag keys are FNames: short identifiers (letters, digits, underscore).
const isTagKey = (value: string): boolean =>
  value.length >= 1 &&
  value.length <= MAX_KEY_CHARS &&
  /^[A-Za-z][A-Za-z0-9_]*$/.test(value);

const dedupeByKey = (tags: UassetMetadataTag[]): UassetMetadataTag[] => {
  const seen = new Set<string>();
  return tags.filter((tag) => {
    if (seen.has(tag.key)) return false;
    seen.add(tag.key);
    return true;
  });
};

// Reads a tag map at pos (int32 count, then count Key/Value FStrings), or null if invalid.
const readTagMapAt = (
  bytes: Uint8Array,
  view: DataView,
  pos: number
): UassetMetadataTag[] | null => {
  if (pos + 4 > bytes.length) {
    return null;
  }
  const count = view.getInt32(pos, true);
  if (count < MIN_TAGS || count > MAX_TAGS) {
    return null;
  }

  const tags: UassetMetadataTag[] = [];
  let p = pos + 4;
  for (let i = 0; i < count; i++) {
    const key = readFString(bytes, view, p);
    if (!key || !isTagKey(key.value)) {
      return null;
    }
    const value = readFString(bytes, view, key.next);
    if (!value || !isPrintable(value.value)) {
      return null;
    }
    tags.push({ key: key.value, value: truncateValue(value.value) });
    p = value.next;
  }
  return tags;
};

const scanAssetRegistry = (
  bytes: Uint8Array,
  view: DataView
): UassetMetadataTag[] => {
  for (let i = 4; i + 4 <= bytes.length; i++) {
    const tags = readTagMapAt(bytes, view, i);
    if (tags && tags.length > 0) {
      return dedupeByKey(tags);
    }
  }
  return [];
};

export const parseUassetMetadata = (
  input: ArrayBuffer | ArrayBufferView
): UassetMetadataTag[] => {
  try {
    const { view, bytes } = toUassetBufferView(input);
    if (bytes.byteLength < 8) {
      return [];
    }
    if (view.getUint32(0, true) !== UASSET_MAGIC) {
      return [];
    }
    const legacy = view.getInt32(4, true);
    if (legacy > LEGACY_VERSION_UE5_MAX || legacy < LEGACY_VERSION_UE5_MIN) {
      return [];
    }
    return scanAssetRegistry(bytes, view);
  } catch {
    return [];
  }
};
