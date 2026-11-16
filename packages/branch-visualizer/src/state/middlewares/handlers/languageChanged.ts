// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import i18nInstance from "../../../config/i18n";
import { PlatformEventTag } from "../../../types/platformEvents";
import { setLanguage } from "../../slices/languageSlice";

import type { PlatformEventHandler } from "./types";
import type { PlatformEvent } from "../../../types/platformEvents";

export const handleLanguageChanged: PlatformEventHandler = (
  event,
  storeApi
) => {
  const platformEvent = event as PlatformEvent;
  if (platformEvent.tagName !== PlatformEventTag.LANGUAGE_CHANGED) return;

  const { language, locale } = platformEvent.data;

  storeApi.dispatch(setLanguage({ language, locale }));
  void i18nInstance.changeLanguage(language);
};
