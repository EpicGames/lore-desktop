// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type { ObservabilityProvider } from "./provider";

const ignore = (): void => undefined;

// Distributors replace this file at build time; the base build sends nothing,
// so it has nothing to ask consent for.
export const installedProvider: ObservabilityProvider = {
  capabilities: { remote: false, crashUpload: false },
  startSession: ignore,
  endSession: ignore,
  event: ignore,
  metric: ignore,
  reportError: ignore,
  record: ignore,
  crashReporterOptions() {
    return undefined;
  },
  setEnabled: ignore,
  flush() {
    return Promise.resolve();
  },
  shutdown() {
    return Promise.resolve();
  },
};
