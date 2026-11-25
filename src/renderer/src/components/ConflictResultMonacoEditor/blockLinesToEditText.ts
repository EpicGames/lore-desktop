// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Lore writes markers with LF in CRLF files, so block lines keep a trailing "\r"
// that Monaco would turn into an empty line. Monaco re-applies the model's EOL.
export function blockLinesToEditText(lines: string[]): string {
  return lines
    .map((line) => (line.endsWith("\r") ? line.slice(0, -1) : line))
    .join("\n");
}
