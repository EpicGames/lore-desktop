// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type { RootState } from "../store";

export const selectLanguage = (state: RootState) =>
  state.languageSlice.language;

export const selectLocale = (state: RootState) => state.languageSlice.locale;

export const selectLanguageReceived = (state: RootState) =>
  state.languageSlice.received;
