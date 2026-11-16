// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

export const SUPPORTED_IMAGES_EXT = ["png", "jpg", "jpeg", "gif", "webp"];

export const isSupportedImage = (path: string) => {
  const ex = new RegExp(`\\.(${SUPPORTED_IMAGES_EXT.join("|")})$`, "i");
  return ex.test(path);
};
