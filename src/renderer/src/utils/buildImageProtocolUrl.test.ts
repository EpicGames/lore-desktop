// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { buildImageProtocolUrl } from "./buildImageProtocolUrl";

const decodeProtocolUrl = (url: string) => {
  const match = url.match(/^lore-file:\/\/image\/([^?]+)/);
  if (!match) throw new Error("Invalid URL format");
  const encoded = match[1];
  const base64 = encoded.replace(/-/g, "+").replace(/_/g, "/");
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const parsed = new URL(url);
  return {
    path: atob(base64 + padding),
    variant: parsed.searchParams.get("variant"),
  };
};

describe("buildImageProtocolUrl", () => {
  it("builds basic path", () => {
    const url = buildImageProtocolUrl("/repo", "/src/image.png");

    expect(url).toMatch(/^lore-file:\/\/image\//);

    const decoded = decodeProtocolUrl(url);
    expect(decoded.path).toBe("/src/image.png");
    expect(decoded.variant).toBeNull();
  });

  it("handles path with spaces", () => {
    const url = buildImageProtocolUrl("/repo", "/src/my image.png");

    const decoded = decodeProtocolUrl(url);
    expect(decoded.path).toBe("/src/my image.png");
  });

  it("normalizes path without leading slash", () => {
    const url = buildImageProtocolUrl("/repo", "src/image.png");

    const decoded = decodeProtocolUrl(url);
    expect(decoded.path).toBe("/src/image.png");
  });

  it("includes variant parameter when provided", () => {
    const url = buildImageProtocolUrl("/repo", "/src/image.png", "theirs");

    expect(url).toContain("?variant=theirs");

    const decoded = decodeProtocolUrl(url);
    expect(decoded.path).toBe("/src/image.png");
    expect(decoded.variant).toBe("theirs");
  });

  it("excludes variant parameter when not provided", () => {
    const url = buildImageProtocolUrl("/repo", "/src/image.png");

    expect(url).not.toContain("?variant");
  });

  it("handles all variant values", () => {
    const variants = ["theirs", "mine", "base"] as const;

    variants.forEach((variant) => {
      const url = buildImageProtocolUrl("/repo", "/src/image.png", variant);

      expect(url).toContain(`variant=${variant}`);

      const decoded = decodeProtocolUrl(url);
      expect(decoded.variant).toBe(variant);
    });
  });

  it("includes byteLength as cache-busting parameter", () => {
    const url = buildImageProtocolUrl(
      "/repo",
      "/src/image.png",
      undefined,
      14799
    );

    expect(url).toContain("byteLength=14799");
    expect(url).not.toContain("variant");
  });

  it("includes both variant and byteLength when provided", () => {
    const url = buildImageProtocolUrl(
      "/repo",
      "/src/image.png",
      "theirs",
      14799
    );

    expect(url).toContain("variant=theirs");
    expect(url).toContain("byteLength=14799");
  });

  it("excludes byteLength parameter when not provided", () => {
    const url = buildImageProtocolUrl("/repo", "/src/image.png");

    expect(url).not.toContain("byteLength=");
  });
  // btoa throws InvalidCharacterError on non-Latin-1 input.
  it("encodes a non-ASCII (Korean) path as UTF-8 base64url", () => {
    const url = buildImageProtocolUrl("/repo", "/Lore_현재_구성도.png");
    const encoded = url.replace("lore-file://image/", "");
    expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/);
    const decoded = Buffer.from(
      encoded.replace(/-/g, "+").replace(/_/g, "/"),
      "base64"
    ).toString("utf8");
    expect(decoded).toBe("/Lore_현재_구성도.png");
  });
});
