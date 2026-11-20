// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Both separators are refused on every platform: a backslash is a filename
// character on macOS but a separator on Windows, so one name must not mean two
// different paths depending on where it lands.
// eslint-disable-next-line no-control-regex
const UNSAFE_SEGMENT_CHARACTER = /[\\/\u0000-\u001f\u007f]/;

export function isSafePathSegment(segment: unknown): segment is string {
  if (typeof segment !== "string" || !segment) return false;
  if (segment === "." || segment === "..") return false;
  return !UNSAFE_SEGMENT_CHARACTER.test(segment);
}

// The local folder a remote repository clones into: the last segment of its
// "/"-separated name ("org/repo" clones into "repo"). The name comes from the
// server, so anything that is not a plain relative path of safe segments is
// refused rather than repaired: null means "do not clone under this name".
export function localCloneFolderName(remoteName: unknown): string | null {
  if (typeof remoteName !== "string" || !remoteName) return null;
  const segments = remoteName.split("/");
  if (!segments.every(isSafePathSegment)) return null;
  return segments[segments.length - 1];
}
