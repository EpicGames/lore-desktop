// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { OBSERVABILITY_DATA_LIST_VERSION } from "@shared/observability";

import { loadAppSettings, saveAppSettings } from "./database";

import type {
  ObservabilityConsentChoice,
  ObservabilityConsentState,
} from "@shared/observability";

export const parseConsentChoice = (
  value: unknown
): ObservabilityConsentChoice | undefined =>
  value === "granted" || value === "denied" ? value : undefined;

const parseDataListVersion = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isInteger(value) ? value : undefined;

export const loadConsentState = (): ObservabilityConsentState => {
  const settings = loadAppSettings();
  const choice = parseConsentChoice(settings.observabilityConsent);
  const dataListVersion = parseDataListVersion(
    settings.observabilityDataListVersion
  );
  // A choice without a version predates versioning, so it was made against an
  // unknown list and counts as stale.
  const needsPrompt =
    choice === undefined ||
    dataListVersion === undefined ||
    dataListVersion < OBSERVABILITY_DATA_LIST_VERSION;
  return { choice, dataListVersion, needsPrompt };
};

// Writes through saveAppSettings directly, not the SAVE_APP_SETTINGS handler,
// which strips these keys from renderer payloads.
export const saveConsentChoice = (choice: ObservabilityConsentChoice): void => {
  saveAppSettings({
    observabilityConsent: choice,
    observabilityDataListVersion: OBSERVABILITY_DATA_LIST_VERSION,
  });
};
