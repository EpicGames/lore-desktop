// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Host-quit entry point. Thin wrapper that delegates to the current
// runtime's shutdown(). The runtime owns the per-plugin teardown loop,
// subsystem disposal, IPC handler removal, and active-runtime clearing.

import { getMainPluginRuntime } from "../MainPluginRuntime";

export async function shutdownPlugins(): Promise<void> {
  const runtime = getMainPluginRuntime();
  if (!runtime) return;
  await runtime.shutdown();
}
