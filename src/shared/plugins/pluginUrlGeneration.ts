// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// A urc-plugin:// URL may lead with a g<N> segment naming the renderer-entry
// generation. It is a path segment, not a query, so the chunks the entry
// imports relatively inherit it and every generation evaluates a fresh module
// graph. Plugin ids are always scoped ("@scope/name"), so it cannot be
// mistaken for one.
const GENERATION_SEGMENT_RE = /^g(?:0|[1-9]\d*)$/;

export function generationSegment(generation: number): string {
  return `g${generation}`;
}

export function isGenerationSegment(segment: string): boolean {
  return GENERATION_SEGMENT_RE.test(segment);
}
