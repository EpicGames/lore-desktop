// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import i18n, { type i18n as I18n } from "i18next";
import { initReactI18next } from "react-i18next";

import {
  ar,
  de,
  en,
  es,
  esMx,
  fr,
  it,
  ja,
  ko,
  pl,
  ptBR,
  ru,
  tr,
  zhCN,
} from "../translations";

const i18nInstance: I18n = i18n.createInstance();

void i18nInstance.use(initReactI18next).init({
  fallbackLng: {
    pt: ["pt-BR"],
    "es-419": ["es-mx"],
    default: ["en"],
  },
  resources: {
    ar: { translation: ar },
    de: { translation: de },
    en: { translation: en },
    es: { translation: es },
    "es-mx": { translation: esMx },
    fr: { translation: fr },
    it: { translation: it },
    ja: { translation: ja },
    ko: { translation: ko },
    pl: { translation: pl },
    "pt-BR": { translation: ptBR },
    ru: { translation: ru },
    tr: { translation: tr },
    "zh-CN": { translation: zhCN },
  },
  debug: false,
  keySeparator: false,
  interpolation: { escapeValue: false },
});

export default i18nInstance;
