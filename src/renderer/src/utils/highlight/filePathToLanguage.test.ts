// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { filePathToLanguage } from "./filePathToLanguage";

describe("filePathToLanguage", () => {
  it.each([
    "model.fbx",
    "scene.obj",
    "asset.gltf",
    "material.mtl",
    "cloud.ply",
    "part.stl",
    "MODEL.FBX",
  ])("maps 3D/asset format %s to text", (path) => {
    expect(filePathToLanguage(path)).toBe("text");
  });

  it("still resolves known code extensions", () => {
    expect(filePathToLanguage("a.ts")).toBe("typescript");
    expect(filePathToLanguage("a.py")).toBe("python");
  });

  it("returns empty string for an unrecognized extension", () => {
    expect(filePathToLanguage("a.unknownext")).toBe("");
  });
});
