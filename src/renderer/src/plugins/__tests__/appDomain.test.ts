// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Unit tests for the renderer-side app domain
// (src/renderer/src/plugins/domains/app.ts).

import { describe, expect, it, vi } from "vitest";

import { app } from "../domains/app";

import type { RootState } from "../../state/store";

const i18nMock = vi.hoisted(() => ({ language: "en", resolvedLanguage: "en" }));
vi.mock("@renderer/utils/i18n", () => ({ default: i18nMock }));

function readLanguage(): { language: string; locale: string } {
  const selector = app.data["app.language"] as (state: RootState) => {
    language: string;
    locale: string;
  };
  return selector({} as RootState);
}

describe("app domain", () => {
  it("exposes the host i18n language and locale", () => {
    expect(readLanguage()).toEqual({ language: "en", locale: "en" });
  });

  it("returns a stable reference so the data plane does not re-emit", () => {
    expect(readLanguage()).toBe(readLanguage());
  });

  it("reports the resolved language with the requested one as the locale", () => {
    i18nMock.language = "en-US";
    i18nMock.resolvedLanguage = "en";
    expect(readLanguage()).toEqual({ language: "en", locale: "en-US" });
  });

  it("falls back to en when i18n has not resolved a language", () => {
    i18nMock.language = "";
    i18nMock.resolvedLanguage = "";
    expect(readLanguage()).toEqual({ language: "en", locale: "en" });
  });
});
