// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Host contract for the "workspace" domain, additive next to "repository"
// and "app". Data and commands are renderer-side
// (src/renderer/src/plugins/domains/workspace.ts) — the host has no view
// state outside Redux.

export interface WorkspaceData {
  // Read-only: applying a view deletes files on disk, so only the host's
  // Repository View dialog (with its dry-run check) can do that. Rules
  // disclose folder names, which is why reading them needs the grant.
  "workspace.view": {
    kind: "whole" | "named" | "custom";
    // The view file's name when kind is "named"; null otherwise.
    name: string | null;
    // View-file pathspec rules; empty when kind is "whole".
    rules: string[];
    revision: string | null;
  };
}

export interface WorkspaceEvents {
  // Declared and grant-allowlisted ahead of a trigger: no view-switching
  // mechanism emits this yet. A subscriber gets nothing until that work
  // lands.
  "workspace.viewChanged": {
    kind: "whole" | "named" | "custom";
    name: string | null;
  };
}

export interface WorkspaceCommands {
  // Opens the host dialog prefilled with `viewFile`; the user still has to
  // press Apply view there. Never applies a change by itself — applying one
  // deletes files, so only the host dialog's own check and preview do that
  // (see WorkspaceData's doc comment above).
  "workspace.requestView": { args: { viewFile: string }; result: void };
}
