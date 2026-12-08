// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type { ObservabilityRecord } from "./types";

type ObservabilityProps = Record<string, string | number | boolean>;

export interface ObservabilityProvider {
  capabilities: { remote: boolean; crashUpload: boolean };
  startSession(info: {
    appVersion: string;
    platform: string;
    arch: string;
  }): void;
  endSession(reason: "quit" | "update" | "crash"): void;
  event(name: string, props: ObservabilityProps): void;
  metric(
    name: string,
    value: number,
    unit: string,
    props: ObservabilityProps
  ): void;
  reportError(
    error: { type: string; message: string; fingerprint: string },
    context: ObservabilityProps
  ): void;
  record(record: ObservabilityRecord): void;
  crashReporterOptions():
    | undefined
    | { submitURL: string; extra?: Record<string, string> };
  setEnabled(enabled: boolean): void;
  flush(deadlineMs: number): Promise<void>;
  shutdown(deadlineMs: number): Promise<void>;
}
