// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// C0/C1 controls and the bidi marks, embeddings, overrides and isolates: a
// folder name can use them to make a path shown to the user (or in a log) read
// as a different one, e.g. U+202E reversing "ppa.evil" into "live.app".
function isUnsafeForDisplay(code: number): boolean {
  return (
    code <= 0x1f ||
    (code >= 0x7f && code <= 0x9f) ||
    code === 0x200e ||
    code === 0x200f ||
    (code >= 0x202a && code <= 0x202e) ||
    (code >= 0x2066 && code <= 0x2069)
  );
}

// For showing or logging only; never act on the result.
export function displayPath(value: unknown): string {
  let shown = "";
  for (const char of String(value)) {
    const code = char.codePointAt(0) ?? 0;
    shown += isUnsafeForDisplay(code)
      ? `\\u{${code.toString(16).toUpperCase().padStart(4, "0")}}`
      : char;
  }
  return shown;
}
