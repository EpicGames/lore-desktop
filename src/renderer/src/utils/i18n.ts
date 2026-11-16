// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import i18n from "i18next";
import { initReactI18next } from "react-i18next";

import { en } from "../translations";

const i18nInstance = i18n.createInstance();

void i18nInstance.use(initReactI18next).init({
  fallbackLng: {
    default: ["en"],
  },
  resources: {
    en: { translation: en },
  },
  debug: false,
  keySeparator: false,
  interpolation: { escapeValue: false },
});

export const t = i18n.t.bind(i18nInstance);

export default i18nInstance;
