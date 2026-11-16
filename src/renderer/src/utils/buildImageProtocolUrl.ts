// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Builds a `lore-file://` protocol URL for serving images directly
// from the main process, bypassing IPC/Redux.
// URL format: lore-file://image/<base64url-encoded-relative-path>?variant=theirs&byteLength=<fileByteLength>
export const buildImageProtocolUrl = (
  _repositoryPath: string,
  filePath: string,
  variant?: "theirs" | "mine" | "base",
  byteLength?: number
) => {
  // filePath is relative like "/src/image.png", combine with repo path
  const relativePath = filePath.startsWith("/") ? filePath : `/${filePath}`;
  const encoded = btoa(relativePath)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  const base = `lore-file://image/${encoded}`;
  const parts: string[] = [];
  if (variant) parts.push(`variant=${variant}`);
  if (byteLength !== undefined) parts.push(`byteLength=${byteLength}`);
  return parts.length ? `${base}?${parts.join("&")}` : base;
};
