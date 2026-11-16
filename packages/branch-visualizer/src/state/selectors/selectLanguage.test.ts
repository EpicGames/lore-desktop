// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, it, expect } from "vitest";

import {
  selectLanguage,
  selectLocale,
  selectLanguageReceived,
} from "./selectLanguage";

import type { RootState } from "../store";

const createState = (
  languageOverrides: Partial<RootState["languageSlice"]> = {}
): RootState =>
  ({
    languageSlice: {
      language: "en",
      locale: "en",
      received: false,
      ...languageOverrides,
    },
  }) as RootState;

describe("selectLanguage", () => {
  it("returns the default language", () => {
    const state = createState();
    expect(selectLanguage(state)).toBe("en");
  });

  it("returns the configured language", () => {
    const state = createState({ language: "de" });
    expect(selectLanguage(state)).toBe("de");
  });
});

describe("selectLocale", () => {
  it("returns the default locale", () => {
    const state = createState();
    expect(selectLocale(state)).toBe("en");
  });

  it("returns the configured locale", () => {
    const state = createState({ locale: "en-US" });
    expect(selectLocale(state)).toBe("en-US");
  });
});

describe("selectLanguageReceived", () => {
  it("returns false by default", () => {
    const state = createState();
    expect(selectLanguageReceived(state)).toBe(false);
  });

  it("returns true when received is set", () => {
    const state = createState({ received: true });
    expect(selectLanguageReceived(state)).toBe(true);
  });
});
