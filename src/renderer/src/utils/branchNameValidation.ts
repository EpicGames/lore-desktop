// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Mirrors the UEFN Branch Manager blocklist (ref 19940) except "/", which is
// allowed for the common user/ticket naming style; see isValidSlashUsage.
const BLOCKED_CHARACTERS = new Set("\t\r\n <>,?;:\"'\\|=*&^%$#@!~`");

// Letters/digits in any script so Latin, Greek, Cyrillic etc. stay valid, but
// only ASCII punctuation from an allowlist: \p{P} would admit "—", "。" etc.
// Enclosing marks (Me) are excluded because they form keycap emoji.
const SUPPORTED_CHARACTER = /^[\p{L}\p{Mn}\p{Mc}\p{Nd}\-_.()[\]{}+/]$/u;

// Some emoji (e.g. ©) are classed as letters, and invisible code points such
// as U+034F or variation selectors are Mn; reject both explicitly.
const UNSUPPORTED_CHARACTER =
  /^[\p{Extended_Pictographic}\p{Default_Ignorable_Code_Point}]$/u;

function hasInvalidSlashUsage(name: string): boolean {
  return name.startsWith("/") || name.endsWith("/") || name.includes("//");
}

// Returns an i18n error key, or null when valid. Empty names are left to the
// form's required check.
export function validateBranchName(name: string): string | null {
  let hasUnsupported = false;
  for (const char of name) {
    if (BLOCKED_CHARACTERS.has(char)) {
      return "branches.dialog.error.invalidCharacters";
    }
    if (!SUPPORTED_CHARACTER.test(char) || UNSUPPORTED_CHARACTER.test(char)) {
      hasUnsupported = true;
    }
  }
  if (hasInvalidSlashUsage(name)) {
    return "branches.dialog.error.invalidSlash";
  }
  return hasUnsupported ? "branches.dialog.error.unsupportedCharacters" : null;
}
