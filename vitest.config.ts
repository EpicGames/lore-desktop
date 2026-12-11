// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createRequire } from "node:module";
import { resolve } from "node:path";

import react from "@vitejs/plugin-react";
import tsconfigPaths from "vite-tsconfig-paths";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    coverage: {
      provider: "v8",
      all: true,
      include: ["src/**/*.{ts,tsx,js,jsx}"],
      exclude: [
        "node_modules/**",
        "dist/**",
        "out/**",
        ".vite/**",
        "**/*.d.ts",
        "**/*.test.*",
      ],
      reportsDirectory: "coverage",
      reporter: ["text", "html", "lcov"],
    },
    projects: [
      {
        plugins: [tsconfigPaths()],
        // Pin to the CJS build the main process actually loads. Both `import`
        // and `require` conditions exist, so an unpinned specifier can load two
        // copies of the SDK and `instanceof GrantDenied` fails against a real one.
        // The /manifest subpath is pinned for the same reason: unpinned it would
        // load dist/manifest/*.mjs beside the bare entry's dist/index.cjs, giving
        // two AccessParseError classes.
        resolve: {
          alias: [
            {
              find: /^@lore-vcs\/desktop-plugins-sdk\/manifest$/,
              replacement: createRequire(__filename).resolve(
                "@lore-vcs/desktop-plugins-sdk/manifest"
              ),
            },
            {
              find: /^@lore-vcs\/desktop-plugins-sdk$/,
              replacement: createRequire(__filename).resolve(
                "@lore-vcs/desktop-plugins-sdk"
              ),
            },
          ],
        },
        test: {
          globals: true,
          name: "main",
          environment: "node",
          include: [
            "src/main/**/*.test.ts",
            "src/shared/**/*.test.ts",
            "src/preload/**/*.test.ts",
          ],
        },
      },
      {
        plugins: [tsconfigPaths()],
        test: {
          globals: true,
          name: "scripts",
          environment: "node",
          include: ["scripts/**/__tests__/**/*.test.ts"],
        },
      },
      {
        plugins: [tsconfigPaths()],
        resolve: {
          alias: [
            {
              find: /^electron-log\/renderer$/,
              replacement: resolve(
                __dirname,
                "src/renderer/src/__mocks__/electronLogRenderer.ts"
              ),
            },
          ],
        },
        test: {
          globals: true,
          name: "renderer",
          environment: "jsdom",
          include: ["src/renderer/**/*.test.ts?(x)"],
          // @epicgames/eds-react ships .css side-imports throughout its runtime
          // (Icon.styles.js pulls in the Text variant stylesheets, etc.).
          // Node's default loader rejects .css files with `Unknown file
          // extension`; inlining @epicgames/eds-react forces vitest to
          // transform it through vite's pipeline, which treats CSS imports as
          // no-op modules in the test environment.
          server: {
            deps: {
              inline: [/@epicgames\/eds-react/],
            },
          },
        },
      },
      {
        plugins: [tsconfigPaths()],
        test: {
          globals: true,
          name: "plugin-sdk",
          environment: "node",
          include: ["packages/plugin-sdk/src/**/__tests__/**/*.test.ts"],
        },
      },
      {
        plugins: [tsconfigPaths()],
        test: {
          globals: true,
          name: "plugin-sdk-react",
          environment: "jsdom",
          include: ["packages/plugin-sdk/src/**/__tests__/**/*.test.tsx"],
          // @epicgames/eds-react ships .css side-imports throughout its
          // runtime. Inlining forces vitest to transform it through vite's
          // pipeline, which treats CSS imports as no-op modules in the test
          // environment.
          server: {
            deps: {
              inline: [/@epicgames\/eds-react/],
            },
          },
        },
      },
      {
        plugins: [tsconfigPaths()],
        test: {
          globals: true,
          name: "plugins",
          environment: "node",
          include: ["packages/plugins/**/src/**/*.test.ts"],
        },
      },
      {
        plugins: [tsconfigPaths()],
        // SDK aliases mirror electron.vite.config.ts so plugin React
        // tests get the same source-of-truth resolution the renderer
        // uses. Critical for context-bearing modules like _internal —
        // the test imports `@lore-vcs/desktop-plugins-sdk/internal` AND the page
        // imports `@lore-vcs/desktop-plugins-sdk/react`; both must land on the same
        // _internal.ts source so PluginBridgeContext is one instance.
        // Without these, exports-map resolution sends the page to
        // dist/_internal.js and the test to source _internal.ts and
        // `useBridge()` sees a different React Context than the
        // Provider supplied.
        // More-specific subpaths must come before less-specific ones.
        resolve: {
          alias: [
            {
              find: "@lore-vcs/desktop-plugins-sdk/react",
              replacement: resolve(
                __dirname,
                "packages/plugin-sdk/src/react.ts"
              ),
            },
            {
              find: "@lore-vcs/desktop-plugins-sdk/internal",
              replacement: resolve(
                __dirname,
                "packages/plugin-sdk/src/react/_internal.ts"
              ),
            },
            {
              find: /^@lore-vcs\/desktop-plugins-sdk$/,
              replacement: resolve(
                __dirname,
                "packages/plugin-sdk/src/index.ts"
              ),
            },
          ],
        },
        test: {
          globals: true,
          name: "plugins-react",
          environment: "jsdom",
          include: ["packages/plugins/**/src/**/*.test.tsx"],
          // Same @epicgames/eds-react .css-side-import handling as
          // plugin-sdk-react.
          server: {
            deps: {
              inline: [/@epicgames\/eds-react/],
            },
          },
        },
      },
      {
        // branch-visualizer is a self-contained copied package (see
        // ref 21704). Its source .tsx uses the emotion css prop via
        // jsxImportSource, so it needs @vitejs/plugin-react with the
        // emotion runtime rather than tsconfigPaths alone.
        plugins: [
          react({
            jsxImportSource: "@emotion/react",
            babel: { plugins: ["@emotion/babel-plugin"] },
          }),
        ],
        test: {
          globals: true,
          name: "branch-visualizer",
          environment: "jsdom",
          include: ["packages/branch-visualizer/src/**/*.test.ts?(x)"],
          // @epicgames/eds-react ships .css side-imports; inline it so vite
          // transforms the CSS to no-op modules under the test env.
          server: {
            deps: {
              inline: [/@epicgames\/eds-react/],
            },
          },
        },
      },
    ],
  },
});
