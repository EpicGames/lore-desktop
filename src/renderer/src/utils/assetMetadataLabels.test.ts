// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { labelForAssetKey } from "./assetMetadataLabels";

describe("labelForAssetKey", () => {
  it("splits snake_case into Title Case", () => {
    expect(labelForAssetKey("asset_type")).toBe("Asset Type");
  });

  it("splits PascalCase into Title Case", () => {
    expect(labelForAssetKey("AssetType")).toBe("Asset Type");
  });

  it("splits camelCase into Title Case", () => {
    expect(labelForAssetKey("assetType")).toBe("Asset Type");
  });

  it("splits at a digit→letter boundary and title-cases", () => {
    expect(labelForAssetKey("lod0Count")).toBe("Lod0 Count");
  });

  it("handles mixed snake_case and PascalCase", () => {
    expect(labelForAssetKey("MyAsset_Name")).toBe("My Asset Name");
  });

  it("leaves already-Title-Cased input unchanged", () => {
    expect(labelForAssetKey("Asset Type")).toBe("Asset Type");
  });

  it("title-cases a single word", () => {
    expect(labelForAssetKey("size")).toBe("Size");
  });

  it("returns an empty string for empty input", () => {
    expect(labelForAssetKey("")).toBe("");
  });
});
