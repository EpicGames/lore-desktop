// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// A plugin build-plugins.mjs will build under --root: buildOnce refuses one
// without a valid manifest, a src/main.ts, or the tsconfig.json it type-checks.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

export const BUILD_PLUGINS_SCRIPT = path.resolve(
  __dirname,
  "..",
  "build-plugins.mjs"
);

const MAIN_TS = `import { definePluginMain } from "@lore-vcs/desktop-plugins-sdk";

export default definePluginMain(() => ({
  register() {
    return undefined;
  },
  activate() {},
  deactivate() {},
}));
`;

function tsconfig(include: readonly string[]): string {
  return `${JSON.stringify(
    {
      compilerOptions: {
        target: "ES2022",
        module: "ESNext",
        moduleResolution: "bundler",
        strict: true,
        skipLibCheck: true,
        noEmit: true,
      },
      include,
    },
    null,
    2
  )}\n`;
}

// Call after writing the plugin's sources: plugin.renderer is declared only
// when src/renderer.ts exists, as buildOnce requires.
export function writeHostPluginScaffold(
  pluginDir: string,
  name: string,
  { typecheckInclude = ["src/**/*.ts"] }: { typecheckInclude?: string[] } = {}
): void {
  mkdirSync(path.join(pluginDir, "src"), { recursive: true });
  const hasRenderer = existsSync(path.join(pluginDir, "src", "renderer.ts"));
  writeFileSync(
    path.join(pluginDir, "package.json"),
    `${JSON.stringify(
      {
        name,
        version: "1.0.0",
        engines: { lore: ">=0.9.0-0 <1.0.0" },
        plugin: {
          main: "dist/main.js",
          ...(hasRenderer ? { renderer: "dist/renderer.js" } : {}),
          access: [],
        },
      },
      null,
      2
    )}\n`
  );
  writeFileSync(path.join(pluginDir, "src", "main.ts"), MAIN_TS);
  writeFileSync(
    path.join(pluginDir, "tsconfig.json"),
    tsconfig(typecheckInclude)
  );
}

// Driven as a subprocess: the builder is a CLI script that runs on import.
export function runBuildPlugins(root: string): void {
  execFileSync(process.execPath, [BUILD_PLUGINS_SCRIPT, "--root", root], {
    stdio: "pipe",
  });
}
