// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import i18n from "i18next";
import { initReactI18next } from "react-i18next";

import { en, ja, ko, zhCN } from "../translations";

export const SUPPORTED_LANGUAGES = ["en", "zh-CN", "ja", "ko"] as const;

export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number];

// Only Simplified Chinese is translated, so every zh variant (zh-TW included)
// resolves to it, as do older Windows tags like zh-Hans-CN. Japanese and Korean
// have a single script each, so their base tag is the resource key. Anything
// else falls back to English, which is also i18next's fallback language.
export const detectLanguage = (
  locales: readonly string[] | undefined
): SupportedLanguage => {
  for (const locale of locales ?? []) {
    const tag = locale.toLowerCase();
    if (tag.startsWith("zh")) return "zh-CN";
    if (tag.startsWith("ja")) return "ja";
    if (tag.startsWith("ko")) return "ko";
    if (tag.startsWith("en")) return "en";
  }
  return "en";
};

// Chromium reports the OS UI languages here, so a Chinese Windows starts in
// Chinese without a language setting.
const browserLocales = (): readonly string[] => {
  if (typeof navigator === "undefined") return [];
  const { languages, language } = navigator;
  return languages?.length ? languages : language ? [language] : [];
};

const i18nInstance = i18n.createInstance();

void i18nInstance.use(initReactI18next).init({
  lng: detectLanguage(browserLocales()),
  fallbackLng: {
    // A bare "zh" request still lands on the Simplified Chinese resources.
    zh: ["zh-CN"],
    default: ["en"],
  },
  resources: {
    en: { translation: en },
    "zh-CN": { translation: zhCN },
    ja: { translation: ja },
    ko: { translation: ko },
  },
  debug: false,
  keySeparator: false,
  interpolation: { escapeValue: false },
});

export const t = i18n.t.bind(i18nInstance);

export default i18nInstance;
