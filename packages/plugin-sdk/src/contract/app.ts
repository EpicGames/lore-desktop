// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Authored host contract for the "app" domain. Events and commands are
// main-side (src/main/plugins/domains/app.ts); data is renderer-side
// (src/renderer/src/plugins/domains/app.ts), since only the renderer owns
// the host's i18n instance.

export interface AppData {
  // Host UI language and locale. Shaped to the branch-visualizer's
  // setLanguage payload so a consumer can forward it verbatim.
  "app.language": { language: string; locale: string };
}

export interface AppEvents {
  // Transcribed from FsChangeSet (src/shared/fs.ts); drift is caught
  // by the domain-side satisfies check.
  "fs.changed": {
    changes: { added: string[]; modified: string[]; deleted: string[] };
  };
}

export interface AppCommands {
  "app.versions": {
    args: Record<string, never>;
    result: { electron: string; chrome: string; node: string };
  };
}
