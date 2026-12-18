// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import {
  setUiLanguage,
  uiLanguage,
  uiLanguageFromLocale,
  uiStrings,
} from "./uiStrings";

describe("uiLanguageFromLocale", () => {
  it.each([
    ["zh-CN", "zh"],
    ["zh-Hans-CN", "zh"],
    ["zh-TW", "zh"],
    ["ja-JP", "ja"],
    ["ko-KR", "ko"],
    ["en-US", "en"],
    ["fr-FR", "en"],
    ["", "en"],
  ])("maps %s to %s", (locale, expected) => {
    expect(uiLanguageFromLocale(locale)).toBe(expected);
  });
});

describe("uiStrings", () => {
  // main/index.ts sets this once `app` is ready; until then the UI is English.
  it("defaults to English and follows setUiLanguage", () => {
    expect(uiLanguage()).toBe("en");
    expect(uiStrings().menu.file).toBe("File");

    setUiLanguage("zh");
    expect(uiLanguage()).toBe("zh");
    expect(uiStrings().menu.file).toBe("文件");

    setUiLanguage("ja");
    expect(uiStrings().menu.file).toBe("ファイル");

    setUiLanguage("ko");
    expect(uiStrings().menu.file).toBe("파일");

    setUiLanguage("en");
    expect(uiStrings().menu.file).toBe("File");
  });

  // The type is a Record over UiLanguage, so this catches a table that was
  // added to the union but never wired into the lookup.
  it("has a table for every language", () => {
    for (const language of ["en", "zh", "ja", "ko"] as const) {
      expect(uiStrings(language).menu.file).not.toBe("");
      expect(uiStrings(language).shareDiagnostics.title).toBe("Lore Desktop");
    }
  });
});
