// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { themeVars } from "@epicgames/eds-react";

import type * as monaco from "monaco-editor";

export const CONFLICT_RESULT_THEME = "conflict-result-dark";

// Resolve a CSS variable reference (e.g. "var(--eds_300_xxx)") to a hex
// color string that Monaco's defineTheme accepts (#RRGGBB or #RRGGBBAA).
// EDS tokens may resolve to rgba() or #hex — both are normalised to hex.
function resolveColor(cssVar: string): string {
  const varMatch = cssVar.match(/^var\((.+)\)$/);
  if (!varMatch) return cssVar;

  const raw = getComputedStyle(document.documentElement)
    .getPropertyValue(varMatch[1])
    .trim();
  if (raw.startsWith("#")) return raw;

  const rgbaMatch = raw.match(
    /^rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\s*\)$/
  );
  if (!rgbaMatch) return raw;

  const [, r, g, b, a] = rgbaMatch;
  const hex = [r, g, b]
    .map((c) => Number(c).toString(16).padStart(2, "0"))
    .join("");
  if (a === undefined) return `#${hex}`;
  return `#${hex}${alphaHex(a)}`;
}

function alphaHex(opacity: string): string {
  return Math.round(Number(opacity) * 255)
    .toString(16)
    .padStart(2, "0");
}

// EDS ships translucent colors as a solid color plus a separate opacity
// token, but Monaco needs them combined into one #RRGGBBAA value.
function resolveTranslucentColor(colorVar: string, opacityVar: string): string {
  return `${resolveColor(colorVar).slice(0, 7)}${alphaHex(resolveColor(opacityVar))}`;
}

// Monaco theme matching the highlight.js "github-dark" palette used in other panels.
//
// Monarch tokenizer rules: keyword, identifier, type.identifier, string, number,
// comment, delimiter, operator, regexp, tag, attribute.name.
//
// Semantic token rules (from TS worker): function, method, variable, property,
// parameter, class, interface, type, enum, enumMember.
// Semantic tokens override Monarch tokens when both apply.
//
// Token `rules` use the github-dark syntax palette (no EDS equivalent).
// Editor chrome `colors` use EDS design tokens, resolved to hex at mount time.
function createConflictResultTheme(): monaco.editor.IStandaloneThemeData {
  const resolve = resolveColor;
  return {
    base: "vs-dark",
    inherit: false,
    rules: [
      // ── Default foreground ─────────────────────────────────────────────
      { token: "", foreground: "c9d1d9" },

      // ── Monarch tokenizer rules ────────────────────────────────────────
      // Keywords — matches hljs .hljs-keyword (#ff7b72)
      { token: "keyword", foreground: "ff7b72" },

      // Identifiers — default foreground (hljs leaves most identifiers unstyled)
      { token: "identifier", foreground: "c9d1d9" },

      // Type-position identifiers (after `:`) — default foreground
      { token: "type.identifier", foreground: "c9d1d9" },

      // Strings — matches hljs .hljs-string (#a5d6ff)
      { token: "string", foreground: "a5d6ff" },

      // Numbers — matches hljs .hljs-number (#79c0ff)
      { token: "number", foreground: "79c0ff" },
      { token: "number.hex", foreground: "79c0ff" },
      { token: "number.octal", foreground: "79c0ff" },
      { token: "number.binary", foreground: "79c0ff" },
      { token: "number.float", foreground: "79c0ff" },

      // Comments — matches hljs .hljs-comment (#8b949e)
      { token: "comment", foreground: "8b949e" },
      { token: "comment.doc", foreground: "8b949e" },

      // Operators — default foreground
      { token: "operator", foreground: "c9d1d9" },

      // Delimiters — default foreground
      { token: "delimiter", foreground: "c9d1d9" },
      { token: "delimiter.bracket", foreground: "c9d1d9" },
      { token: "delimiter.angle", foreground: "c9d1d9" },

      // Regex — matches hljs .hljs-regexp (#a5d6ff)
      { token: "regexp", foreground: "a5d6ff" },

      // JSX tags — matches hljs .hljs-name (#7ee787)
      { token: "tag", foreground: "7ee787" },

      // JSX attributes — matches hljs .hljs-attr (#79c0ff)
      { token: "attribute.name", foreground: "79c0ff" },
      { token: "attribute.value", foreground: "a5d6ff" },

      // ── Semantic token rules (from TS worker) ──────────────────────────
      // These override Monarch tokens when semantic highlighting is enabled.

      // Functions & methods — matches hljs .hljs-title.function_ (#d2a8ff)
      { token: "function", foreground: "d2a8ff" },
      { token: "method", foreground: "d2a8ff" },

      // Variables — default foreground
      { token: "variable", foreground: "c9d1d9" },

      // Properties — default foreground
      { token: "property", foreground: "c9d1d9" },

      // Parameters — default foreground
      { token: "parameter", foreground: "c9d1d9" },

      // Class/interface/type names — matches hljs .hljs-built_in (#ffa657)
      { token: "class", foreground: "ffa657" },
      { token: "interface", foreground: "ffa657" },
      // "type" rule matches semantic token; "type.identifier" (more specific) matches Monarch
      { token: "type", foreground: "ffa657" },

      // Enums — matches hljs .hljs-variable (#79c0ff)
      { token: "enum", foreground: "79c0ff" },
      { token: "enumMember", foreground: "79c0ff" },

      // Type parameters — default foreground
      { token: "typeParameter", foreground: "c9d1d9" },
    ],
    colors: {
      "editor.background": resolve(themeVars.color.neutral[100]),
      "editor.foreground": resolve(themeVars.color.foreground.primary),
      "editor.lineHighlightBackground": resolve(themeVars.color.neutral[150]),
      "editorLineNumber.foreground": resolve(
        themeVars.color.foreground.secondary
      ),
      "editorLineNumber.activeForeground": resolve(
        themeVars.color.foreground.primary
      ),
      "editor.selectionBackground": resolveTranslucentColor(
        themeVars.color.palette.blue[500],
        themeVars.opacity.highlight
      ),
      "editor.inactiveSelectionBackground": resolve(
        themeVars.color.transparent.light["065"]
      ),
      "editorGutter.background": resolve(
        themeVars.color.background.elevated.medium
      ),
      "editorCursor.foreground": resolve(themeVars.color.foreground.primary),

      // Scrollbar — match global 8px scrollbar (always visible when scrollable)
      "scrollbarSlider.background": resolve(themeVars.color.border.subtle),
      "scrollbarSlider.hoverBackground": resolve(
        themeVars.color.transparent.light["035"]
      ),
      "scrollbarSlider.activeBackground": resolve(
        themeVars.color.transparent.light["035"]
      ),
      "scrollbar.shadow": resolve(themeVars.color.transparent.full),

      // Borders & widgets
      "editorWidget.background": resolve(
        themeVars.color.background.elevated.low
      ),
      "editorWidget.border": resolve(themeVars.color.border.subtle),
    },
  };
}

// Cached theme instance — avoids repeated getComputedStyle calls (18 per
// creation) that block the main thread on every Monaco mount.
let cachedTheme: monaco.editor.IStandaloneThemeData | null = null;

export function getConflictResultTheme(): monaco.editor.IStandaloneThemeData {
  if (!cachedTheme) {
    cachedTheme = createConflictResultTheme();
  }
  return cachedTheme;
}

// CSS classes used by Monaco deltaDecorations for conflict block styling
export const decorationClassNames = {
  unresolvedBlock: "conflict-block-unresolved",
  unresolvedBlockLine: "conflict-block-unresolved-line",
  resolvedBlockLine: "conflict-block-resolved-line",
  insertLineBackground: "conflict-insert-line-bg",
  insertLineGutter: "conflict-insert-line-gutter",
  deletedLineBackground: "conflict-deleted-line-bg",
  deletedLineGutter: "conflict-deleted-line-gutter",
} as const;
