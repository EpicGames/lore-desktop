// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { en, zhCN } from "@renderer/translations";
import { describe, expect, it } from "vitest";

const placeholders = (value: string): string[] =>
  (value.match(/\{\{\s*[^}]+?\s*\}\}/g) ?? [])
    .map((token) => token.replace(/\s+/g, ""))
    .sort();

const tags = (value: string): string =>
  (value.match(/<\/?[a-z]+>/g) ?? []).sort().join("");

describe("Simplified Chinese translations", () => {
  // A key added to English without Chinese copy would silently render English
  // text in the middle of a Chinese UI.
  it("covers exactly the English keys", () => {
    expect(Object.keys(zhCN)).toEqual(Object.keys(en));
  });

  it("leaves no value empty", () => {
    for (const [key, value] of Object.entries(zhCN)) {
      expect(value.trim(), key).not.toBe("");
    }
  });

  // Interpolated values and <Trans> children break when a translation drops or
  // renames a placeholder or a tag.
  it("keeps every placeholder and markup tag", () => {
    for (const [key, value] of Object.entries(en)) {
      const translated = zhCN[key];
      expect(placeholders(translated), key).toEqual(placeholders(value));
      expect(tags(translated), key).toBe(tags(value));
    }
  });

  it("translates the headline copy rather than copying the English", () => {
    expect(zhCN.branches).toBe("分支");
    expect(zhCN["commit.changes"]).toBe("提交改动");
    expect(zhCN["settings.menu.privacy"]).toBe("隐私");
    expect(zhCN["repositories.delete.confirmWord"]).toBe("删除");
  });
});
