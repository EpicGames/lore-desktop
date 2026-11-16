// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Separator is \0 because both parts (plugin id and data key) are
// user-controlled strings and \0 cannot appear in plugin ids or data keys —
// it is not valid in JSON string keys or typical identifiers.
// Not exported: callers must go through compositeKey/compositeKeyPrefix so
// the separator stays one decision rather than something each consumer can
// re-derive. Exporting it would re-open exactly the drift this file closes.
const COMPOSITE_SEPARATOR = "\0";

export function compositeKey(a: string, b: string): string {
  return `${a}${COMPOSITE_SEPARATOR}${b}`;
}

// Prefix for scanning all composite keys belonging to `a`.
// Used by disposePlugin-style bulk teardown.
export function compositeKeyPrefix(a: string): string {
  return `${a}${COMPOSITE_SEPARATOR}`;
}
