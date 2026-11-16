// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { parseUassetMetadata } from "./parseUassetMetadata";
import { parseUassetThumbnail } from "./parseUassetThumbnail";

import type { UassetPreview } from "@shared/fs";

export const parseUassetPreview = (
  input: ArrayBuffer | ArrayBufferView
): UassetPreview => {
  const thumbnail = parseUassetThumbnail(input);
  return {
    metadata: parseUassetMetadata(input),
    // slice() copies just the image range; posting the view itself would
    // clone its backing buffer, i.e. the entire asset.
    thumbnail: thumbnail
      ? { mime: thumbnail.mime, data: thumbnail.data.slice().buffer }
      : null,
  };
};
