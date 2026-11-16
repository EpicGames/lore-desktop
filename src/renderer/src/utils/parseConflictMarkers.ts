// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type { ConflictBlock } from "@shared/conflicts";

const MARKER_OURS_START = "<<<<<<<";
const MARKER_BASE_START = "|||||||";
const MARKER_SEPARATOR = "=======";
const MARKER_THEIRS_END = ">>>>>>>";

const ALL_MARKERS = [
  MARKER_OURS_START,
  MARKER_BASE_START,
  MARKER_SEPARATOR,
  MARKER_THEIRS_END,
];

// When a file lacks a trailing newline, the next conflict marker can end up
// concatenated with the preceding content on the same line after split("\n").
// Find the position of an embedded marker (not at index 0) that is not part
// of a longer run of the same character and is followed by whitespace or EOL.
function findEmbeddedMarker(line: string): number {
  for (const marker of ALL_MARKERS) {
    const idx = line.indexOf(marker);
    if (idx <= 0) continue;
    if (line[idx - 1] === marker[0]) continue;
    const after = idx + marker.length;
    if (
      after < line.length &&
      line[after] !== " " &&
      line[after] !== "\t" &&
      line[after] !== "\r"
    )
      continue;
    return idx;
  }
  return -1;
}

function splitEmbeddedMarkers(lines: string[]): string[] {
  const result: string[] = [];
  for (const line of lines) {
    const idx = findEmbeddedMarker(line);
    if (idx > 0) {
      result.push(line.substring(0, idx));
      result.push(line.substring(idx));
    } else {
      result.push(line);
    }
  }
  return result;
}

export function parseConflictMarkers(content: string): ConflictBlock[] {
  const lines = splitEmbeddedMarkers(content.split("\n"));
  const blocks: ConflictBlock[] = [];

  let i = 0;
  let contextBefore: string[] = [];

  while (i < lines.length) {
    if (!lines[i].startsWith(MARKER_OURS_START)) {
      contextBefore.push(lines[i]);
      i++;
      continue;
    }

    const oursLines: string[] = [];
    const theirsLines: string[] = [];
    let j = i + 1;

    while (
      j < lines.length &&
      !lines[j].startsWith(MARKER_SEPARATOR) &&
      !lines[j].startsWith(MARKER_BASE_START)
    ) {
      oursLines.push(lines[j]);
      j++;
    }

    if (j >= lines.length) return [];

    const baseLines: string[] = [];
    if (lines[j].startsWith(MARKER_BASE_START)) {
      j++;
      while (j < lines.length && !lines[j].startsWith(MARKER_SEPARATOR)) {
        baseLines.push(lines[j]);
        j++;
      }
      if (j >= lines.length) return [];
    }

    j++; // skip =======

    while (j < lines.length && !lines[j].startsWith(MARKER_THEIRS_END)) {
      theirsLines.push(lines[j]);
      j++;
    }

    if (j >= lines.length) return [];

    const contextAfter: string[] = [];
    let k = j + 1;
    while (k < lines.length && !lines[k].startsWith(MARKER_OURS_START)) {
      contextAfter.push(lines[k]);
      k++;
    }

    blocks.push({
      blockIndex: blocks.length,
      oursLines,
      theirsLines,
      baseLines,
      contextBefore: [...contextBefore],
      contextAfter,
    });

    contextBefore = [...contextAfter];
    i = k;
  }

  return blocks;
}
