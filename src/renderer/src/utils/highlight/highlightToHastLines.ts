// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { isRegistered, lowlight } from "./lowlight";

import type { Root, RootContent, Element, Text, Properties } from "hast";

export type HighlightLine = RootContent[];

export const lineToRoot = (children: RootContent[]): Root => ({
  type: "root",
  children,
});

function toClassList(value: Properties["className"]): string[] {
  if (Array.isArray(value)) return value.filter(Boolean) as string[];
  if (typeof value === "string") return value.split(/\s+/).filter(Boolean);
  return [];
}

export const MATCH_NEWLINES = /\r\n|\r|\n/;

// Above this length, skip highlighting: highlightAuto runs every grammar
// synchronously and backtracks for minutes on large non-code files, freezing the UI.
export const MAX_HIGHLIGHT_CHARS = 500_000;

// Highlights content via lowlight, then splits the hast tree by newlines
export function highlightToHastLines(
  language: string | undefined,
  code: string
): { language: string | undefined; hast: HighlightLine[] } {
  if (!code) {
    return { language, hast: [] };
  }

  const root =
    code.length > MAX_HIGHLIGHT_CHARS
      ? null
      : isRegistered(language)
        ? lowlight.highlight(language, code)
        : lowlight.highlightAuto(code);
  language = root?.data?.language ?? language;

  if (!root || !root.children || root.children.length === 0) {
    const parts = code.split(MATCH_NEWLINES);
    const lines: HighlightLine[] = [[]];

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i].replace(/\r$/, "");
      if (part.length > 0) {
        lines[lines.length - 1].push({ type: "text", value: part } as Text);
      }
      if (i < parts.length - 1) {
        lines.push([]);
      }
    }

    return { language, hast: lines };
  }

  const lines: HighlightLine[] = [[]];

  const pushText = (text: string, classNames: string[] = []) => {
    const parts = text.split(MATCH_NEWLINES);
    for (let i = 0; i < parts.length; i++) {
      // Trim a trailing \r if text came from mixed endings
      const part = parts[i].replace(/\r$/, "");

      if (part.length > 0) {
        if (classNames.length) {
          lines[lines.length - 1].push({
            type: "element",
            tagName: "span",
            properties: { className: [...classNames] },
            children: [{ type: "text", value: part }],
          } as Element);
        } else {
          lines[lines.length - 1].push({ type: "text", value: part } as Text);
        }
      } else if (classNames.length) {
        lines[lines.length - 1].push({
          type: "element",
          tagName: "span",
          properties: { className: [...classNames] },
          children: [],
        } as Element);
      }

      if (i < parts.length - 1) {
        lines.push([]);
      }
    }
  };

  const walk = (nodes: HighlightLine, inherited: string[] = []) => {
    for (const node of nodes) {
      if (node.type === "text") {
        pushText(node.value ?? "", inherited);
      } else if (node.type === "element") {
        const cls = toClassList(node.properties?.className);
        const next = cls.length ? [...inherited, ...cls] : inherited;
        if (node.children?.length) {
          walk(node.children as HighlightLine, next);
        }
      }
    }
  };

  walk(root.children ?? [], []);
  return { language, hast: lines };
}
