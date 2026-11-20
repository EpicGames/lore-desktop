// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Variables that turn a spawned Electron binary into plain Node or preload code
// into it. The app never sets them, so if present they came from the user's
// shell or a planted file; children must not inherit them.
// Windows treats names case-insensitively, so match `node_options` too.
const CODE_EXECUTION_ENV_KEYS = ["ELECTRON_RUN_AS_NODE", "NODE_OPTIONS"];

export const childProcessEnv = (
  env: NodeJS.ProcessEnv,
  extra: Record<string, string> = {}
): NodeJS.ProcessEnv => {
  const result: NodeJS.ProcessEnv = { ...env, ...extra };
  for (const key of Object.keys(result)) {
    if (CODE_EXECUTION_ENV_KEYS.includes(key.toUpperCase())) {
      delete result[key];
    }
  }
  return result;
};
