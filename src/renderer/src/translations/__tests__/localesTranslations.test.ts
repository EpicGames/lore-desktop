// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { en, ja, ko, zhCN } from "@renderer/translations";
import { describe, expect, it } from "vitest";

const placeholders = (value: string): string[] =>
  (value.match(/\{\{\s*[^}]+?\s*\}\}/g) ?? [])
    .map((token) => token.replace(/\s+/g, ""))
    .sort();

const tags = (value: string): string =>
  (value.match(/<\/?[a-z]+>/g) ?? []).sort().join("");

type Locale = Record<string, string>;

const locales: [string, Locale][] = [
  ["Simplified Chinese", zhCN],
  ["Japanese", ja],
  ["Korean", ko],
];

// A handful of keys that must read as translated copy, so a file that kept the
// English values everywhere still fails.
const headlines: Record<string, Record<string, string>> = {
  "Simplified Chinese": { branches: "分支", "commit.changes": "提交改动" },
  Japanese: { branches: "ブランチ", "commit.changes": "変更をコミット" },
  Korean: { branches: "브랜치", "commit.changes": "변경 사항 커밋" },
};

describe.each(locales)("%s translations", (name, locale) => {
  // A key added to English without translated copy would silently render
  // English text in the middle of a translated UI.
  it("covers exactly the English keys", () => {
    expect(Object.keys(locale)).toEqual(Object.keys(en));
  });

  it("leaves no value empty", () => {
    for (const [key, value] of Object.entries(locale)) {
      expect(value.trim(), key).not.toBe("");
    }
  });

  // Interpolated values and <Trans> children break when a translation drops or
  // renames a placeholder or a tag.
  it("keeps every placeholder and markup tag", () => {
    for (const [key, value] of Object.entries(en)) {
      const translated = locale[key];
      expect(placeholders(translated), key).toEqual(placeholders(value));
      expect(tags(translated), key).toBe(tags(value));
    }
  });

  it("translates the headline copy rather than copying the English", () => {
    for (const [key, expected] of Object.entries(headlines[name])) {
      expect(locale[key], key).toBe(expected);
    }
  });
});
