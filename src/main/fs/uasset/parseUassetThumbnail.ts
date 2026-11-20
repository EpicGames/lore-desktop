// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Validates a UE5 .uasset/.umap and scans for the embedded PNG/JPEG thumbnail.
// The FPackageFileSummary layout shifts across UE5 minor versions, so we
// avoid walking the full header: image bytes are always preceded by an int32
// ImageSize in FObjectThumbnail, which is enough to confirm a real match.

import { toUassetBufferView } from "./uassetBufferView";
import { exceedsImageLimits } from "../../utils/imageDimensions";

import type { UassetThumbnail } from "@shared/fs";

// data is a view into the asset buffer; copy it out before it outlives the asset.
export type EmbeddedThumbnail = {
  mime: UassetThumbnail["mime"];
  data: Uint8Array;
};

const UASSET_MAGIC = 0x9e2a83c1;
// UE5 family: -8 initial, -9..-12 are newer revisions (5.x / UEFN).
const LEGACY_VERSION_UE5_MAX = -8;
const LEGACY_VERSION_UE5_MIN = -12;

// UE writes small thumbnails (256x256 by default). The image is copied out and
// decoded by the renderer, so a crafted asset must not declare a huge one.
export const MAX_THUMBNAIL_BYTES = 8 * 1024 * 1024;
export const THUMBNAIL_IMAGE_LIMITS = { maxSide: 4096, maxPixels: 4096 * 4096 };

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47] as const;
const JPEG_MAGIC = [0xff, 0xd8, 0xff] as const;

const findEmbeddedImage = (
  bytes: Uint8Array,
  view: DataView
): EmbeddedThumbnail | null => {
  for (let i = 4; i < bytes.length - 4; i++) {
    let mime: EmbeddedThumbnail["mime"] | null = null;

    if (
      bytes[i] === PNG_MAGIC[0] &&
      bytes[i + 1] === PNG_MAGIC[1] &&
      bytes[i + 2] === PNG_MAGIC[2] &&
      bytes[i + 3] === PNG_MAGIC[3]
    ) {
      mime = "image/png";
    } else if (
      bytes[i] === JPEG_MAGIC[0] &&
      bytes[i + 1] === JPEG_MAGIC[1] &&
      bytes[i + 2] === JPEG_MAGIC[2]
    ) {
      mime = "image/jpeg";
    }

    if (!mime) continue;

    // int32 ImageSize precedes the bytes; reject random magic-byte matches.
    const imageSize = view.getInt32(i - 4, true);
    if (imageSize <= 0 || i + imageSize > bytes.length) {
      continue;
    }
    // A real match that is too large to preview ends the search: there is
    // one thumbnail per asset.
    const data = bytes.subarray(i, i + imageSize);
    if (
      imageSize > MAX_THUMBNAIL_BYTES ||
      exceedsImageLimits(data, THUMBNAIL_IMAGE_LIMITS)
    ) {
      return null;
    }
    return { mime, data };
  }
  return null;
};

export const parseUassetThumbnail = (
  input: ArrayBuffer | ArrayBufferView
): EmbeddedThumbnail | null => {
  try {
    const { view, bytes } = toUassetBufferView(input);
    if (bytes.byteLength < 8) {
      return null;
    }
    if (view.getUint32(0, true) !== UASSET_MAGIC) {
      return null;
    }
    const legacy = view.getInt32(4, true);
    if (legacy > LEGACY_VERSION_UE5_MAX || legacy < LEGACY_VERSION_UE5_MIN) {
      return null;
    }
    return findEmbeddedImage(bytes, view);
  } catch {
    return null;
  }
};
