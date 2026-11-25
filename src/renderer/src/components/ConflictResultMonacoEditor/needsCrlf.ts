// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type { ConflictBlock } from "@shared/conflicts";

// An unresolved purely-additive file is only a placeholder line, so Monaco would
// pick LF; the block lines keep the file's "\r" and reveal its real EOL.
export function needsCrlf(content: string, blocks: ConflictBlock[]): boolean {
  if (content.includes("\r\n")) return false;
  return blocks.some((b) =>
    [b.oursLines, b.theirsLines, b.baseLines, b.contextBefore, b.contextAfter]
      .flat()
      .some((line) => line.endsWith("\r"))
  );
}
