// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Renderer entry for @lore/branch-explorer. Registers the Branch Explorer
// page via provide() so the tab chrome paints at boot without loading the
// page body. The page body is a lazySlot that resolves on demand.

import { lazySlot } from "@lore-vcs/desktop-plugins-sdk";
import { definePluginRenderer } from "@lore-vcs/desktop-plugins-sdk/renderer";

export default definePluginRenderer(() => ({
  register(reg) {
    // keepAlive: navigation hides this page, so HostIpcProvider.dispose() — and the
    // revision-history cancellation it drives — runs only on plugin deactivation/reload
    // or repository close.
    // TODO: Cancel in-flight history loads when the page is hidden (ref 24318)
    reg.provide(
      "page:main",
      lazySlot(() => import("./pages/branchExplorerPage")),
      {
        nav: {
          scope: "repository-tabs",
          label: "Explorer view",
          icon: "BranchIcon",
          priority: 35,
          contributesTo: "branches",
          defaultView: true,
          description: "Displays branches in a visualizer",
        },
        keepAlive: true,
      }
    );
    return undefined;
  },

  activate(ctx) {
    ctx.log.info("renderer activated");
  },

  deactivate() {
    // No-op: provide() disposable handles cleanup.
  },
}));
