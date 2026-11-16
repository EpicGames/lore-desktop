// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Build-time host<->plugin contract: both sides must externalize the same set.
// Never imported by a plugin at runtime.
export const PLUGIN_EXTERNALS: readonly string[] = Object.freeze([
  "react",
  "react/jsx-runtime",
  "react-dom",
  "react-dom/client",
  "@lore-vcs/desktop-plugins-sdk",
  "@lore-vcs/desktop-plugins-sdk/react",
  "@lore-vcs/desktop-plugins-sdk/renderer",
  "@epicgames/eds-react",
]);
