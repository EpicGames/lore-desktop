// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

export interface PerformanceSettings {
  useSharedStore: boolean;
  sharedStorePath: string;
  useBackgroundService: boolean;
  serviceRunning: boolean;
  serviceBinaryPath: string;
}

export interface PerformanceSettingsUpdate {
  useSharedStore?: boolean;
  useBackgroundService?: boolean;
  clearSharedStorePath?: boolean;
}

export interface PerformanceSettingsResult {
  settings: PerformanceSettings;
  saved: boolean;
  error?: string;
}

export interface PerformanceSharedStorePickResult {
  canceled: boolean;
  settings?: PerformanceSettings;
  error?: string;
}

export const PERFORMANCE_SETTING_KEYS = [
  "performanceSharedStorePath",
  "performanceUseBackgroundService",
] as const;
