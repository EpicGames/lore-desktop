// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Web-client CR descriptions embed uploaded images as `crowd://<address>`,
// where address is the REST form of a Lore content address: the 32-byte hash
// and 16-byte context as lowercase hex, joined by a dash. The bytes live in
// the repository's partition on the Lore server.
const DESCRIPTION_IMAGE_SCHEME = "crowd://";
const DESCRIPTION_IMAGE_ADDRESS = /^[0-9a-f]{64}-[0-9a-f]{32}$/;

export type DescriptionImageMimeType =
  | "image/png"
  | "image/jpeg"
  | "image/gif"
  | "image/webp";

export type DescriptionImageRefusal =
  | "invalid-address"
  | "no-repository"
  | "not-found"
  | "too-large"
  | "unsupported-type"
  | "busy"
  | "failed";

export type DescriptionImageResult =
  | {
      ok: true;
      mimeType: DescriptionImageMimeType;
      bytes: Uint8Array<ArrayBuffer>;
      // Lore id of the repository main read from: its loaded one at the time.
      repositoryId: string;
    }
  | { ok: false; reason: DescriptionImageRefusal };

export function isDescriptionImageAddress(value: unknown): value is string {
  return typeof value === "string" && DESCRIPTION_IMAGE_ADDRESS.test(value);
}

export function descriptionImageAddressFromSrc(
  src: string | undefined
): string | null {
  if (!src?.startsWith(DESCRIPTION_IMAGE_SCHEME)) return null;
  const address = src.slice(DESCRIPTION_IMAGE_SCHEME.length);
  return isDescriptionImageAddress(address) ? address : null;
}
