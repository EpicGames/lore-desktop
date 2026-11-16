// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type { PluginRecord } from "./pluginRecord";

export type PluginMgmtListResult = PluginRecord[];

// Payload of the PLUGIN_MGMT_CHANGED broadcast: the full snapshot, so the
// renderer replaces rather than patches its copy.
export type PluginMgmtChangedPayload = PluginRecord[];

export type PluginMgmtInstallOrigin = "picker" | "drop";

// How main treats `zipPath` depends on `origin`. The renderer realm is shared
// with plugin bundles, so only the "picker" origin keeps the invariant that a
// plugin cannot install a zip the user did not pick; "drop" trades that away
// by decision (Decisions.md, goal 00010, 2026-10-11) until realm isolation
// restores it.
// Two-phase: a first call without `confirmReplace` returns "needs-confirm"
// when the plugin id is already installed; the renderer calls again with
// `confirmReplace: true` to proceed.
export interface PluginMgmtInstallArgs {
  zipPath: string;
  // "picker": zipPath must be a path main itself returned from dialog:openFile
  // this session (allow-list, checked before any filesystem access).
  // "drop": zipPath is renderer-supplied (webUtils.getPathForFile on a dropped
  // File) and is accepted after full validation WITHOUT a native confirmation.
  // Decision 2026-10-11 (Decisions.md, goal 00010): this widens the threat
  // model — a plugin bundle in the shared renderer realm could install any zip
  // already on disk; realm isolation is the follow-up that restores the invariant.
  origin: PluginMgmtInstallOrigin;
  // Client-minted token echoed on PLUGIN_MGMT_INSTALL_PROGRESS. Correlation only;
  // main never trusts it for anything else.
  installId: string;
  confirmReplace?: boolean;
}

export type PluginMgmtInstallPhase =
  | "validating"
  | "extracting"
  | "checking"
  | "installing"
  | "activating"
  | "done"
  | "failed";

export interface PluginMgmtInstallProgressPayload {
  installId: string;
  phase: PluginMgmtInstallPhase;
  // Only during "extracting": bytes written / declared uncompressed total, 0–100.
  percent?: number;
  // Only with "failed": the bare error message, never a stack.
  message?: string;
}

export type PluginMgmtRevealResult = void;

// `pluginId` is the validated manifest id (@scope/name). On "installed" it
// lets the renderer select the plugin it just installed instead of diffing
// the list before and after, which mis-attributes any plugin that lands in
// between; on "needs-confirm" it names the plugin being replaced.
export type PluginMgmtInstallResult =
  | { status: "installed"; pluginId: string }
  | {
      status: "needs-confirm";
      pluginId: string;
      existingVersion: string;
      incomingVersion: string;
    };

// Markdown of the plugin's README, or null when it ships none.
export type PluginMgmtReadmeResult = string | null;

export type PluginRendererErrorStage = "import" | "brand-check" | "register";

// Sent on PLUGIN_RENDERER_ERROR by host renderer code, not by the plugin.
export interface PluginRendererErrorPayload {
  pluginId: string;
  stage: PluginRendererErrorStage;
  // The thrown error's message only; never a stack.
  message: string;
}

// Resolves PLUGIN_MGMT_LINK_DEV. On "canceled", the user dismissed main's
// folder dialog — nothing changed and no broadcast follows. pluginId is the
// validated manifest id so the renderer can select the plugin it just linked.
export type PluginMgmtLinkDevResult =
  | { status: "linked"; pluginId: string }
  | { status: "canceled" };

export type PluginRendererEntryAction = "load" | "unload" | "reload";

// Payload of the PLUGIN_RENDERER_ENTRY broadcast; sent by main after a
// post-boot (re)load or teardown of a plugin that declares manifest.renderer.
export interface PluginRendererEntryPayload {
  pluginId: string;
  action: PluginRendererEntryAction;
  // Manifest-relative renderer entry; present for load/reload.
  renderer?: string;
  // Absolute plugin dir; dev-server /@fs/ URLs only. Packaged builds ignore it.
  pluginPath?: string;
  // Per-plugin, strictly increasing. The renderer puts it in the import URL so
  // each generation evaluates a fresh module graph: a leading g<N> path
  // segment for urc-plugin:// (inherited by split chunks), ?v= for dev /@fs/.
  generation: number;
}

// Sent on PLUGIN_RENDERER_ENTRY_REGISTERED by host renderer code (the entry
// loader), not by the plugin, after register() succeeded for that generation.
export interface PluginRendererEntryRegisteredPayload {
  pluginId: string;
  generation: number;
}
