// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Activation lifecycle only; the page surface is registered by the
// renderer entry (src/renderer.ts) via provide().

import { definePluginMain } from "@lore-vcs/desktop-plugins-sdk";

export default definePluginMain(() => ({
  register(_reg) {
    // Scaffold — no eager activation; the renderer entry drives the page.
    return undefined;
  },

  activate(_ctx) {
    // Scaffold — no main-side work beyond lifecycle presence.
  },

  deactivate() {
    // No-op: cleanup is handled by the renderer entry's deactivate().
  },
}));
