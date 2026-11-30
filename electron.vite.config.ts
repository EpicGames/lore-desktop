// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { homedir } from "node:os";
import { resolve } from "path";

import react from "@vitejs/plugin-react";
import { defineConfig, externalizeDepsPlugin } from "electron-vite";

import {
  bundledPackagesPlugin,
  bundledWorkerPackagesPlugin,
} from "./scripts/bundledPackages.mjs";
import { pluginDevServing } from "./scripts/pluginDevRoots";
import { devInlineScriptCsp } from "./scripts/vitePluginCsp";
import { pluginImportMap } from "./scripts/vitePluginImportMap";
import {
  resolveAppDataDir,
  resolveUserPluginsRoot,
} from "./src/shared/plugins/pluginsRoot";

const userPluginsRoot = resolveUserPluginsRoot(
  resolveAppDataDir({
    platform: process.platform as NodeJS.Platform,
    homedir: homedir(),
    env: process.env,
  })
);

// electron-vite 3 maps only Electron <= 35 to build targets and falls back to
// node22/chrome134 above that. Match Electron 45 (Node 24.22, Chromium 156);
// bump with Electron, or the output is just transpiled more than needed.
const NODE_TARGET = "node24.22";
const CHROME_TARGET = "chrome156";

// One parse feeds both the /@fs/ allow-list and the Fast Refresh exclusion.
const devServing = pluginDevServing(process.env.LORE_PLUGIN_DEV_ROOTS, {
  projectRoot: resolve(__dirname),
  userPluginsRoot,
});

export default defineConfig({
  main: {
    plugins: [
      externalizeDepsPlugin(),
      bundledPackagesPlugin("main", resolve(__dirname)),
    ],
    resolve: {
      alias: {
        "@shared": resolve("src/shared"),
      },
    },
    build: {
      target: NODE_TARGET,
      rollupOptions: {
        // Worker entries (loreWorker: utilityProcess child; uassetPreviewWorker:
        // worker_threads) are emitted next to index.js in out/main so the host
        // can spawn them at runtime.
        input: {
          index: resolve("src/main/index.ts"),
          loreWorker: resolve("src/main/lore/loreWorker.ts"),
          uassetPreviewWorker: resolve(
            "src/main/fs/uasset/uassetPreviewWorker.ts"
          ),
        },
      },
    },
  },
  preload: {
    // No externalizeDepsPlugin: the windows run sandboxed, and a sandboxed
    // preload can only require electron itself, so every package
    // must be bundled in. scripts/verifyPreloadSandbox.cjs checks the output.
    plugins: [bundledPackagesPlugin("preload", resolve(__dirname))],
    build: {
      target: NODE_TARGET,
    },
    resolve: {
      alias: {
        "@renderer": resolve("src/renderer/src"),
        "@shared": resolve("src/shared"),
      },
    },
  },
  renderer: {
    build: {
      target: CHROME_TARGET,
      rollupOptions: {
        input: {
          main: resolve(__dirname, "src/renderer/index.html"), // main SPA tab
          layout: resolve(__dirname, "src/renderer/console.html"), // dev console wrapper
        },
      },
      outDir: "out/renderer",
    },
    server: {
      fs: {
        // Allow /@fs/ access to the project root so resolvePluginEntryUrl
        // can serve native plugin bundles under packages/plugins/@*/* via
        // Vite's transform pipeline in dev — bare-specifier imports
        // inside the plugin bundle (`import React from "react"`) need
        // the transform. Vite's default allow-list is the project root
        // already; setting it explicitly documents the intent and
        // survives any future root override.
        //
        // Also allow the user plugins root ({appData}/lore-desktop/plugins)
        // so user-installed plugins can serve their dist/ plugin bundles
        // through the same /@fs/ path. The whole root rather than each
        // installed plugin's folder: this list is fixed when the dev server
        // starts, so per-plugin entries would leave a plugin installed
        // mid-session unloadable until restart.
        //
        // Vite checks fs.allow lexically and follows symlinks, so anything a
        // symlink inside these roots points at is servable. Accepted for
        // dev: the roots are the developer's own folders, and zip installs
        // refuse symlink entries.
        //
        // Linked development plugin folders (from "Link a plugin folder" on
        // the Plugins screen) are served through /@fs/ only from the roots
        // named in LORE_PLUGIN_DEV_ROOTS, separated by path.delimiter. A
        // linked folder outside those roots fails to import under `pnpm dev`
        // with Vite's fs-allow error — point the variable at the parent
        // folder of your plugin projects. Packaged builds use urc-plugin://
        // and are unaffected.
        allow: devServing.fsAllow,
      },
    },
    base: "./",
    resolve: {
      // Single React/emotion instance across the app and pre-bundled EDS chunks.
      dedupe: ["react", "react-dom", "react/jsx-runtime", "@emotion/react"],
      // Array form so we can mix regex entries with string prefix entries.
      // ORDERING RULE: more-specific @lore-vcs/desktop-plugins-sdk/* subpath aliases
      // must precede the bare @lore-vcs/desktop-plugins-sdk prefix alias. Vite iterates
      // top-to-bottom and uses the first prefix match — if the bare entry
      // comes first it swallows subpath imports and the build fails with
      // ENOTDIR. Apply the same rule when adding any new subpath alias.
      alias: [
        { find: "@renderer", replacement: resolve("src/renderer/src") },
        { find: "@shared", replacement: resolve("src/shared") },
        // Deep-import alias for the SDK's internal React context seed. Kept
        // out of the package's public `exports` map so plugin authors can't
        // reach it; the host consumes it to wire the per-plugin bridge into
        // plugin surface subtrees (see src/renderer/src/components/plugins).
        {
          find: /^@lore-vcs\/desktop-plugins-sdk\/_internal\/(.+)$/,
          replacement: resolve("packages/plugin-sdk/src/_internal/$1"),
        },
        {
          find: "@lore-vcs/desktop-plugins-sdk/internal",
          replacement: resolve("packages/plugin-sdk/src/react/_internal"),
        },
        // Bridge composition layer. The per-namespace factories + the single
        // createBridge function physically live under src/main/plugins/bridge/
        // (colocated with the main-side transport wiring they were factored
        // out of), but they're pure composition over SDK types — no electron
        // or node imports — so the renderer resolves them through this alias
        // and shares the same files. See tsconfig.web.json for the matching
        // TypeScript path.
        {
          find: "@pluginBridge",
          replacement: resolve("src/main/plugins/bridge"),
        },
        // Point the public entries at TypeScript source so vite can compile
        // them as native ESM for the renderer. The tsc-built CJS versions
        // in dist/ work for the main process (via the package's exports
        // map) and for tests (via resetModules + dynamic import), but vite
        // serves linked workspace packages without pre-bundling and its
        // ESM loader cannot read CJS named exports. These aliases only
        // apply to the renderer; main + preload configs above do not
        // rewrite the specifier.
        {
          find: "@lore-vcs/desktop-plugins-sdk/renderer",
          replacement: resolve("packages/plugin-sdk/src/renderer.ts"),
        },
        {
          find: "@lore-vcs/desktop-plugins-sdk/react",
          replacement: resolve("packages/plugin-sdk/src/react.ts"),
        },
        {
          find: "@lore-vcs/desktop-plugins-sdk",
          replacement: resolve("packages/plugin-sdk/src/index.ts"),
        },
      ],
    },
    plugins: [
      react({
        jsxImportSource: "@emotion/react",
        babel: {
          plugins: ["@emotion/babel-plugin"],
        },
        // Skip React Fast Refresh for pre-built plugin bundles served in dev
        // via /@fs/ — the preamble throws "Identifier 'inWebWorker' has
        // already been declared" on them (see
        // scripts/pluginBundleRefreshExclude.ts). Bundles in linked dev
        // plugin folders are covered through the same LORE_PLUGIN_DEV_ROOTS
        // roots the fs allow-list above uses — see pluginDevServing. Bare
        // imports in these bundles still resolve via Vite core import-analysis.
        exclude: devServing.refreshExclude,
      }),
      // Build-only: emits plugin-deps entry chunks + a <script
      // type="importmap"> in the production index.html so packaged-mode native
      // plugin bundles can resolve their bare imports (`react`,
      // `@lore-vcs/desktop-plugins-sdk/react`, `@epicgames/eds-react`). No-op
      // in dev — the dev /@fs/ + Vite-transform path continues to handle bare
      // imports under `pnpm dev`. See scripts/vitePluginImportMap.ts.
      pluginImportMap(),
      // Dev-only: allows Vite's own inline scripts (the React Fast Refresh
      // preamble) by nonce. See scripts/vitePluginCsp.ts.
      devInlineScriptCsp(),
      // Build-only: records the third-party packages inlined into the
      // renderer for THIRD_PARTY_LICENSES.txt (see scripts/bundledPackages.mjs).
      bundledPackagesPlugin("renderer", resolve(__dirname)),
    ],
    worker: {
      // Monaco's ?worker imports are separate Rollup builds; record them too.
      plugins: () => [
        bundledWorkerPackagesPlugin("renderer", resolve(__dirname)),
      ],
    },
    optimizeDeps: {
      // Pre-bundled so a later re-optimize can't split React and crash the
      // renderer (`useMemo` of null). Covers icons too — plugins reach them
      // through this barrel, leaving no icon subpaths to discover lazily.
      include: ["@epicgames/eds-react"],
      // Vite's default pre-bundle targets (chrome87, edge88, …) are older than
      // esbuild 0.28 can lower destructuring to; match the renderer build target.
      esbuildOptions: { target: CHROME_TARGET },
    },
  },
});
