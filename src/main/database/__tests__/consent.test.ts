// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { OBSERVABILITY_DATA_LIST_VERSION } from "@shared/observability";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  loadConsentState,
  parseConsentChoice,
  saveConsentChoice,
} from "../consentStore";
import { loadAppSettings, saveAppSettings, setupDatabase } from "../database";

const { stored } = vi.hoisted(() => ({
  stored: { settings: undefined as string | undefined },
}));

vi.mock("electron", () => ({
  app: { getPath: () => "/fake-user-data" },
}));

vi.mock("electron-log", () => ({
  default: { info: vi.fn(), debug: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

// better-sqlite3 is built for Electron's ABI and cannot load under vitest, so
// this records the app_settings row in memory.
vi.mock("better-sqlite3", () => ({
  default: class {
    pragma() {
      return [{ name: "user_disabled" }, { name: "dev" }, { name: "ino" }];
    }
    prepare(sql: string) {
      return {
        run: (json?: string) => {
          if (sql.includes("INSERT INTO app_settings")) stored.settings = json;
        },
        all: () => [],
        get: () =>
          sql.includes("SELECT settings FROM app_settings") && stored.settings
            ? { settings: stored.settings }
            : undefined,
      };
    }
    transaction(fn: () => void) {
      return Object.assign(() => fn(), { immediate: () => fn() });
    }
  },
}));

beforeEach(() => {
  stored.settings = undefined;
  setupDatabase();
});

describe("consent storage", () => {
  it("round-trips the choice and the current data-list version", () => {
    saveConsentChoice("denied");

    expect(loadConsentState()).toEqual({
      choice: "denied",
      dataListVersion: OBSERVABILITY_DATA_LIST_VERSION,
      needsPrompt: false,
    });
  });

  it("needs a prompt when no choice is stored", () => {
    expect(loadConsentState()).toEqual({
      choice: undefined,
      dataListVersion: undefined,
      needsPrompt: true,
    });
  });

  it("needs no prompt after saving at the current version", () => {
    saveConsentChoice("granted");

    expect(loadConsentState().needsPrompt).toBe(false);
  });

  it("needs a prompt again when the stored version is older", () => {
    saveAppSettings({
      observabilityConsent: "granted",
      observabilityDataListVersion: 0,
    });

    expect(loadConsentState()).toEqual({
      choice: "granted",
      dataListVersion: 0,
      needsPrompt: true,
    });
  });

  it("needs a prompt when a choice is stored without a version", () => {
    saveAppSettings({ observabilityConsent: "granted" });

    expect(loadConsentState().needsPrompt).toBe(true);
  });

  it("treats a malformed stored choice as no choice", () => {
    stored.settings = JSON.stringify({
      observabilityConsent: "yes",
      observabilityDataListVersion: OBSERVABILITY_DATA_LIST_VERSION,
    });

    expect(loadConsentState()).toMatchObject({
      choice: undefined,
      needsPrompt: true,
    });
  });

  it("parseConsentChoice accepts only the two choices", () => {
    expect(parseConsentChoice("granted")).toBe("granted");
    expect(parseConsentChoice("denied")).toBe("denied");
    for (const value of [
      "GRANTED",
      "",
      "yes",
      true,
      1,
      null,
      undefined,
      {},
      ["granted"],
    ]) {
      expect(parseConsentChoice(value)).toBeUndefined();
    }
  });

  it("survives a window-settings save", () => {
    saveConsentChoice("granted");
    saveAppSettings({ width: 1280, height: 800, isMaximized: false });

    expect(loadConsentState()).toEqual({
      choice: "granted",
      dataListVersion: OBSERVABILITY_DATA_LIST_VERSION,
      needsPrompt: false,
    });
    expect(loadAppSettings()).toMatchObject({ width: 1280, height: 800 });
  });
});
