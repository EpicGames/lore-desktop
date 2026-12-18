// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import i18n, { detectLanguage } from "./i18n";

describe("detectLanguage", () => {
  it.each([
    [["zh-CN"], "zh-CN"],
    [["zh-Hans-CN"], "zh-CN"],
    // Only Simplified Chinese ships, so a Traditional tag resolves to it rather
    // than dropping the whole UI back to English.
    [["zh-TW"], "zh-CN"],
    [["en-US"], "en"],
    [["ja-JP"], "ja"],
    [["ko-KR"], "ko"],
    [["ja"], "ja"],
    // The OS list is in preference order: the first supported tag wins.
    [["en-US", "zh-CN"], "en"],
    [["fr-FR", "zh-CN"], "zh-CN"],
    [["fr-FR", "ko-KR"], "ko"],
    [[], "en"],
    [undefined, "en"],
  ])("maps %j to %s", (locales, expected) => {
    expect(detectLanguage(locales)).toBe(expected);
  });
});

describe("i18n instance", () => {
  // jsdom reports en-US, so the suite keeps asserting the English copy.
  it("starts in English for an English browser", () => {
    expect(i18n.language).toBe("en");
    expect(i18n.t("ok")).toBe("Ok");
  });

  it("resolves Simplified Chinese keys", () => {
    expect(i18n.t("branches", { lng: "zh-CN" })).toBe("分支");
    expect(i18n.t("branches", { lng: "zh" })).toBe("分支");
  });

  it("resolves Japanese and Korean keys", () => {
    expect(i18n.t("branches", { lng: "ja" })).toBe("ブランチ");
    expect(i18n.t("branches", { lng: "ko" })).toBe("브랜치");
  });
});
