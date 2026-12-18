// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// The plugin's own i18next instance, separate from the one @lore-vcs/branch-visualizer
// owns. Both are driven from the host's `app.language` subscription in
// branchExplorerPage.tsx; sharing one instance would let either package's
// resource set clobber the other's.

import i18n, { type i18n as I18n } from "i18next";
import { initReactI18next, useTranslation } from "react-i18next";

import en from "./en.json";
import ja from "./ja.json";
import ko from "./ko.json";
import zh from "./zh.json";

const i18nInstance: I18n = i18n.createInstance();

void i18nInstance.use(initReactI18next).init({
  lng: "en",
  fallbackLng: "en",
  resources: {
    en: { translation: en },
    "zh-CN": { translation: zh },
    ja: { translation: ja },
    ko: { translation: ko },
  },
  debug: false,
  // Keys are literal dotted strings ("page.title"), not nested lookup paths.
  keySeparator: false,
  interpolation: { escapeValue: false },
  // Synchronous init, so t() resolves on the very first render instead of
  // after a microtask — the page mounts before app.language is delivered.
  initAsync: false,
  react: { useSuspense: false },
});

export default i18nInstance;

// Binds callers to this instance rather than whichever one a surrounding
// I18nextProvider supplies (the host's, in-process).
export const useBranchExplorerTranslation = () =>
  useTranslation(undefined, { i18n: i18nInstance });
