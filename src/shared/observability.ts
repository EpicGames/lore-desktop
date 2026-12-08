// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

export type ObservabilityConsentChoice = "granted" | "denied";

// Bump when the list of collected data changes: a stored choice made against an
// older list no longer counts, so the user is asked again.
export const OBSERVABILITY_DATA_LIST_VERSION = 1;

export interface ObservabilityCapabilities {
  remote: boolean;
}

export interface ObservabilityConsentState {
  choice?: ObservabilityConsentChoice;
  dataListVersion?: number;
  needsPrompt: boolean;
}

// saved is false when the choice was not stored, including a grant the user
// declined in the native confirmation.
export interface ObservabilityConsentSetResult {
  state: ObservabilityConsentState;
  saved: boolean;
  // The grant was not confirmed (native dialog declined, or superseded by a
  // deny); a deliberate refusal, not a save failure.
  declined?: boolean;
}

// Renderer -> main payloads over observability:record. These are the intended
// shapes only: the sender is untrusted, so main validates every field.
export interface CommandHandledPayload {
  kind: "commandHandled";
  commandId: string;
  // High-resolution epoch ms: performance.timeOrigin + performance.now().
  handledAt: number;
}

export interface RepositoryContextPayload {
  kind: "repositoryContext";
  fileCount?: number;
  headRevision?: number;
  branchCount?: number;
}

export type ObservabilityRecordPayload =
  | CommandHandledPayload
  | RepositoryContextPayload;

// Only the dedicated consent path may write these; the generic app-settings
// save strips them, because plugins share window.api.
export const OBSERVABILITY_CONSENT_SETTING_KEYS = [
  "observabilityConsent",
  "observabilityDataListVersion",
] as const;
