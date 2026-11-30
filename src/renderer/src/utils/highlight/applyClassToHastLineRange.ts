// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type { LineRange } from "./lineRangesFromCharDiffs";
import type { HighlightLine } from "@renderer/utils/highlight/highlightToHastLines";
import type { Element, RootContent, Text } from "hast";

export const getHastNodeTextValue = (n: RootContent) => {
  if (n.type === "text") {
    return n.value ?? "";
  }
  if (n.type === "element") {
    return (n.children?.[0] as Text)?.value ?? "";
  }
  return "";
};

export const getHastNodeClasses = (n: RootContent): string[] => {
  if (n.type !== "element") {
    return [];
  }
  const className = n.properties?.className;
  if (Array.isArray(className)) {
    return className.filter((c) => !!c) as string[];
  }
  if (typeof className === "string") {
    return className.split(/\s+/).filter(Boolean);
  }
  return [];
};

export const buildHastTextNode = (value: string): Text => ({
  type: "text",
  value,
});

export const buildHastElementSpanNode = (
  className: string[],
  value: string
): Element => ({
  type: "element",
  tagName: "span",
  properties: { className },
  children: value ? [buildHastTextNode(value)] : [],
});

// Split a single top-level HAST node into up to 3 pieces, preserving classes
export const splitHastNodeByRange = (
  node: RootContent,
  range: LineRange,
  extraClass: string
): RootContent[] => {
  const [start, end] = range;

  const baseClasses = getHastNodeClasses(node);
  const text = getHastNodeTextValue(node);
  const textBeforeRange = text.slice(0, start);
  const textRange = text.slice(start, end);
  const textAfterRange = text.slice(end);

  const out: RootContent[] = [];
  if (textBeforeRange) {
    if (node.type === "element") {
      out.push(buildHastElementSpanNode(baseClasses, textBeforeRange));
    } else {
      out.push(buildHastTextNode(textBeforeRange));
    }
  }
  if (textRange) {
    out.push(buildHastElementSpanNode([...baseClasses, extraClass], textRange));
  }
  if (textAfterRange) {
    if (node.type === "element") {
      out.push(buildHastElementSpanNode(baseClasses, textAfterRange));
    } else {
      out.push(buildHastTextNode(textAfterRange));
    }
  }
  return out.length ? out : [node];
};

// Apply a [start,end] flat range to a whole line (top-level array), splitting across nodes.
// A line contains text or element nodes, with the assumption that elements always have 1 text child
export const applyClassToHastLineRange = (
  hastLine: HighlightLine,
  [start, end]: [number, number],
  extraClass: string
): HighlightLine => {
  if (end <= start) {
    return hastLine.slice();
  }

  const out: HighlightLine = [];
  let pos = 0;

  for (let i = 0; i < hastLine.length; i++) {
    const n = hastLine[i];
    const len = getHastNodeTextValue(n).length;

    if (len === 0) {
      out.push(n);
      continue;
    }

    const segStart = pos;
    const segEnd = pos + len;

    // Fix if the ranges overlap
    const clampedStart = Math.max(start, segStart);
    const clampedEnd = Math.min(end, segEnd);
    if (clampedStart < clampedEnd) {
      // Convert the absolute range to the specific node range
      const localStart = clampedStart - segStart;
      const localEnd = clampedEnd - segStart;

      const pieces = splitHastNodeByRange(
        n,
        [localStart, localEnd],
        extraClass
      );
      out.push(...pieces);

      if (clampedEnd < segEnd) {
        // If we matched the range already, adds any non-touched subsequent node in the current line back
        for (let j = i + 1; j < hastLine.length; j++) out.push(hastLine[j]);
        return out;
      }
    } else {
      out.push(n);
    }

    pos = segEnd;
  }

  return out;
};
