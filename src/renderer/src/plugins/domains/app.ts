// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import i18nInstance from "@renderer/utils/i18n";

import { defineRendererDomain } from "./defineRendererDomain";

import type { AppData, DataImplsFor } from "@lore-vcs/desktop-plugins-sdk";

// Language is not in Redux, so the selector ignores state and reads i18next
// directly. The returned object is cached by value so the data plane's
// identity-diff doesn't re-emit on every dispatch, and read lazily because
// i18next resolves the language after this module's import.
// ponytail: the host has no language switcher, so this never re-emits —
// hook i18next's `languageChanged` here if that changes.
let cached: { language: string; locale: string } | null = null;

function selectAppLanguage(): { language: string; locale: string } {
  // `language` is what was requested (may be region-qualified, e.g. en-US);
  // `resolvedLanguage` is what i18next actually loaded resources for.
  const locale = i18nInstance.language || "en";
  const language = i18nInstance.resolvedLanguage || locale;
  if (cached?.language !== language || cached.locale !== locale) {
    cached = { language, locale };
  }
  return cached;
}

export const app = defineRendererDomain({
  data: {
    "app.language": selectAppLanguage,
  } satisfies DataImplsFor<AppData>,

  // Empty sections keep the domain's shape uniform with `repository` so the
  // union-typed `rendererDomains` reads stay well-typed.
  events: {},
  commands: {},
});
