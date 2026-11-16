// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { parseUassetPreview } from "./parseUassetPreview";
import {
  PNG_BYTES,
  tagMap,
  toArrayBuffer,
  uassetHeader,
  withEmbeddedImage,
} from "./uassetFixtures";

describe("parseUassetPreview", () => {
  it("copies the thumbnail into its own buffer sized to the image", () => {
    const asset = withEmbeddedImage(uassetHeader(), PNG_BYTES);
    const { thumbnail } = parseUassetPreview(asset);

    expect(thumbnail?.mime).toBe("image/png");
    expect(thumbnail?.data.byteLength).toBe(PNG_BYTES.length);
    expect([...new Uint8Array(thumbnail!.data)]).toEqual(PNG_BYTES);
  });

  it("returns metadata and a null thumbnail when no image is embedded", () => {
    const asset = toArrayBuffer(
      uassetHeader(),
      tagMap([
        { key: "AssetClass", value: "Material" },
        { key: "Dimensions", value: "1024x1024" },
      ])
    );

    expect(parseUassetPreview(asset)).toEqual({
      metadata: [
        { key: "AssetClass", value: "Material" },
        { key: "Dimensions", value: "1024x1024" },
      ],
      thumbnail: null,
    });
  });

  it("returns an empty preview for a non-uasset buffer", () => {
    expect(
      parseUassetPreview(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]))
    ).toEqual({ metadata: [], thumbnail: null });
  });
});
