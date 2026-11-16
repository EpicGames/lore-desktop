// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// @lore-vcs/desktop-plugins-sdk/react — React hook utilities for plugin authors.
//
// EDS is not re-exported here — plugins import `@epicgames/eds-react` directly,
// and the host externalizes it so they resolve to its single instance. The
// internal context seed (`PluginBridgeContext`) lives in `./react/_internal`
// and is intentionally absent from the package `exports`.

export {
  useCurrentRepository,
  type RepositoryInfo,
} from "./react/useCurrentRepository";

export { useEvents } from "./react/useEvents";

export { createPluginDataHook } from "./react/usePluginData";

export { usePageActivation } from "./react/usePageActivation";

// `useBridge` exposes the per-plugin bridge so plugin page authors can reach
// imperative surfaces not covered by higher-level hooks. The internal context
// stays hidden — plugin surfaces can only receive a bridge from a host-
// installed provider, not construct one, so this doesn't broaden the security
// surface.
export { useBridge } from "./react/_internal";
