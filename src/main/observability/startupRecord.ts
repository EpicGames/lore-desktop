// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { OBSERVABILITY_SCHEMA_VERSION } from "./types";

import type { StartupRecord } from "./types";

type Screen = NonNullable<StartupRecord["firstUsableScreen"]>;

export function createStartupRecorder(deps: {
  emit(r: StartupRecord): void;
  now(): number;
  nowIso(): string;
}) {
  const marks: Partial<StartupRecord["marks"]> = {};
  let screen: Screen | undefined;
  let emitted = false;

  function emit(): void {
    if (emitted || marks.processStart === undefined) return;
    emitted = true;
    const record: StartupRecord = {
      kind: "startup",
      schemaVersion: OBSERVABILITY_SCHEMA_VERSION,
      timestamp: deps.nowIso(),
      marks: { ...marks, processStart: marks.processStart },
    };
    if (screen !== undefined) record.firstUsableScreen = screen;
    try {
      deps.emit(record);
    } catch {
      // A sink fault must not reach startup or quit.
    }
  }

  function markOnce(name: "appReady" | "windowShown"): void {
    if (!emitted && marks[name] === undefined) marks[name] = deps.now();
  }

  return {
    markProcessStart(at: number): void {
      if (marks.processStart === undefined && Number.isFinite(at)) {
        marks.processStart = at;
      }
    },

    markAppReady(): void {
      markOnce("appReady");
    },

    markWindowShown(): void {
      markOnce("windowShown");
    },

    // Every renderer and plugin can send this, so only the first one counts and
    // its mark is held inside the process's own lifetime.
    markFirstUsable(_senderId: string, at: number, firstScreen: Screen): void {
      const start = marks.processStart;
      if (emitted || start === undefined || !Number.isFinite(at)) return;
      const now = deps.now();
      marks.firstUsable = Math.min(Math.max(at, start), Math.max(start, now));
      screen = firstScreen;
      emit();
    },

    // At quit, for a session that never became usable.
    flush(): void {
      emit();
    },
  };
}
