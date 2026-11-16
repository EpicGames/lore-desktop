// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type { HLJSApi, Language } from "highlight.js";

// Define the Verse language for Highlight.js
// Based on the official VSCode TextMate grammar
export const verse = (_hljs: HLJSApi): Language => {
  const IDENT_WITH_QUOTE = /[A-Za-z_][A-Za-z0-9_]*(?:'[^\\{}'"<>#]*)?/;

  return {
    name: "Verse",
    aliases: ["verse"],
    keywords: {
      keyword:
        "and or not with do until catch then else of at return yield break continue is " +
        "over when where while next in var set ref alias live using if for loop spawn",
      literal: "true false",
      type: "int float void agent string logic class array map option",
      built_in: "Print Sleep",
    },
    contains: [
      // Decorators like @editable
      {
        className: "meta",
        begin: /@[A-Za-z_][A-Za-z0-9_]*/,
        relevance: 0,
      },
      // Special modifiers in angle brackets like <override>, <suspends>
      {
        className: "meta",
        begin: /<[A-Za-z_][A-Za-z0-9_]*>/,
        relevance: 0,
      },
      // Block comments with nesting support <#...#>
      {
        className: "comment",
        begin: /<#/,
        end: /#>/,
        contains: ["self"],
        relevance: 0,
      },
      // Line comments #
      {
        className: "comment",
        begin: /#/,
        end: /$/,
        relevance: 0,
      },
      // Paths starting with /
      {
        className: "string",
        begin: /\/[A-Za-z0-9_][A-Za-z0-9_\-.]*(@[A-Za-z0-9_][A-Za-z0-9_\-.]*)?/,
        end: /(?=\s|$|[(){}[\];,])/,
        relevance: 5,
      },
      // Hex numbers
      {
        className: "number",
        begin: /\b0x[0-9A-Fa-f]+\b/,
        relevance: 0,
      },
      // Character literals 0o (octal)
      {
        className: "string",
        begin: /\b0o[0-9A-Fa-f]+\b/,
        relevance: 0,
      },
      // Character literals 0u (unicode)
      {
        className: "string",
        begin: /\b0u[0-9A-Fa-f]+\b/,
        relevance: 0,
      },
      // Decimal numbers with optional units
      {
        className: "number",
        begin: /\b\d+(?:\.\d+)?(?:e[+-]?\d+)?/,
        relevance: 0,
      },
      // String literals with interpolation and escape sequences
      {
        className: "string",
        begin: /"/,
        end: /"/,
        illegal: /\n/,
        contains: [
          // Interpolation blocks {expr}
          {
            className: "subst",
            begin: /\{/,
            end: /\}/,
          },
          // Escape sequences
          {
            className: "string",
            begin: /\\./,
          },
        ],
      },
      // Character literals with escape sequences
      {
        className: "string",
        begin: /'/,
        end: /'/,
        contains: [
          {
            className: "string",
            begin: /\\./,
          },
        ],
      },
      // Markup tags
      {
        className: "meta",
        begin: /<(?![/#=>])/,
        end: />/,
        contains: [
          {
            className: "subst",
            begin: /\{/,
            end: /\}/,
          },
        ],
      },
      // Closing markup tags
      {
        className: "meta",
        begin: /<\//,
        end: />/,
      },
      // Function definitions with := or = operator
      {
        className: "title function",
        match:
          /[A-Za-z_][A-Za-z0-9_]*(?=(?:\s*(?:<[^>]+>|\([^)]*\)))*\s*(?::[^=]+)?\s*:?=)/,
        relevance: 5,
      },
      // Definition identifiers (after var, set, ref, alias, live, in, is)
      {
        className: "title",
        begin:
          /\b(?:var|set|ref|alias|live|in|is)\s+[A-Za-z_][A-Za-z0-9_]*(?:'[^\\{}'"<>#]*)?/,
        returnBegin: true,
        contains: [
          {
            className: "keyword",
            begin: /\b(?:var|set|ref|alias|live|in|is)\b/,
          },
          {
            className: "title",
            begin: IDENT_WITH_QUOTE,
            relevance: 0,
          },
        ],
      },
      // Operators
      {
        className: "operator",
        begin: /=>|->|\.\.|:=|\+=|-=|\*=|\/=|[+\-*/<>]=?|[&|@.;,:]|[(){}[\]]/,
        relevance: 0,
      },
    ],
  };
};
