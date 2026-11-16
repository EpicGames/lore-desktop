// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// @lore-vcs/desktop-plugins-sdk/renderer — renderer-side entry contract for plugins.

export type { DataHandle, RendererDataNamespace } from "./data";
export type { DeactivationContext, PluginLog } from "./types";

export type {
  PluginRendererEntry,
  RendererActivationContext,
  RendererRegistrar,
} from "./renderer/definePluginRenderer";

export {
  definePluginRenderer,
  isPluginRendererEntry,
} from "./renderer/definePluginRenderer";
