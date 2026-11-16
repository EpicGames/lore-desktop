// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { build } from "esbuild";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { PLUGIN_EXTERNALS as SDK_EXTERNALS } from "../../packages/plugin-sdk/src/externals";
import {
  PLUGIN_EXTERNALS as HOST_EXTERNALS,
  PLUGIN_EXTERNAL_NAMED_EXPORTS,
} from "../pluginExternals.mjs";
import { pluginImportMap } from "../vitePluginImportMap";

describe("PLUGIN_EXTERNALS mirror", () => {
  it("matches the SDK's published list exactly, in order", () => {
    expect(HOST_EXTERNALS).toEqual(SDK_EXTERNALS);
  });

  it("is frozen on both sides", () => {
    expect(Object.isFrozen(HOST_EXTERNALS)).toBe(true);
    expect(Object.isFrozen(SDK_EXTERNALS)).toBe(true);
  });
});

describe("react-dom/client", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = mkdtempSync(path.join(os.tmpdir(), "plugin-externals-"));
  });

  afterEach(() => {
    rmSync(tmpDir, { recursive: true, force: true });
  });

  // esbuild extends the `react-dom` external to its subpaths, so the bundle
  // keeps a bare "react-dom/client" import; the import map is keyed by exact
  // specifier and must carry it too, or a packaged build cannot resolve it.
  it("is an import-map key for the bare import a plugin bundle emits", async () => {
    const entry = path.join(tmpDir, "entry.js");
    writeFileSync(
      entry,
      `import { createRoot } from "react-dom/client";\nexport default createRoot;\n`
    );

    const result = await build({
      entryPoints: [entry],
      bundle: true,
      write: false,
      format: "esm",
      platform: "browser",
      absWorkingDir: process.cwd(),
      external: [...HOST_EXTERNALS],
      logLevel: "silent",
      metafile: true,
    });

    const emittedExternals = Object.values(result.metafile.outputs).flatMap(
      (output) => output.imports.filter((i) => i.external).map((i) => i.path)
    );
    expect(emittedExternals).toEqual(["react-dom/client"]);
    for (const specifier of emittedExternals) {
      expect(HOST_EXTERNALS).toContain(specifier);
    }
  });

  // react-dom/client is CJS, so `export *` in the import-map chunk would
  // surface no names; each must be enumerated.
  it("gets an import-map chunk that exports its client API by name", () => {
    expect(PLUGIN_EXTERNAL_NAMED_EXPORTS["react-dom/client"]).toEqual([
      "createRoot",
      "hydrateRoot",
      "version",
    ]);

    const plugin = pluginImportMap();
    const load = plugin.load as
      | ((id: string) => string | null)
      | { handler: (id: string) => string | null };
    const fn = typeof load === "function" ? load : load.handler;
    const src = String(fn.call(plugin, "\0urc-plugin-deps:react-dom-client"));

    expect(src).toContain('import * as M from "react-dom/client"');
    expect(src).toContain("export const createRoot = M.createRoot;");
    expect(src).toContain("export const hydrateRoot = M.hydrateRoot;");
    expect(src).toContain("export const version = M.version;");
  });
});
