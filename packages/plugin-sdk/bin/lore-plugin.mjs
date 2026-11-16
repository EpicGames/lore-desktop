#!/usr/bin/env node
// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// The bin target points to a build artifact (dist/cli/index.mjs), but pnpm
// creates node_modules/.bin symlinks before postinstall runs. This launcher
// always exists on disk, so the symlink can be created immediately. If the
// SDK has not been built yet, we fail at runtime with a clear message.

import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";
import { existsSync } from "node:fs";

const cliPath = join(
  dirname(fileURLToPath(import.meta.url)),
  "../dist/cli/index.mjs"
);

if (!existsSync(cliPath)) {
  console.error(
    "The plugin SDK has not been built yet.\n" +
      "Run `pnpm build:sdk` from the repository root, or\n" +
      "`pnpm --filter @lore-vcs/desktop-plugins-sdk build`."
  );
  process.exit(1);
}

await import(pathToFileURL(cliPath).href);
