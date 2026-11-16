// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { runBuildPlugins, writeHostPluginScaffold } from "./hostPluginFixture";

// Bundled as CommonJS, so each require() of an external goes through the
// banner's shim rather than an ESM import.
const CJS_PROBE = `module.exports = [
  typeof require("react").createElement,
  typeof require("react-dom").createPortal,
  typeof require("react-dom/client").createRoot,
].join(",");
`;

const PROBE_REEXPORT = `export { default } from "../lib/probe.cjs";\n`;

// The bundle is loaded by plain node, which resolves the externalized React
// specifiers through the node_modules link the builder adds to a root outside
// the workspace.
// A function default is a lazy page loader; calling it loads the split chunk.
function importDefault(file: string): string {
  return execFileSync(
    process.execPath,
    [
      "--input-type=module",
      "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON",
      "-e",
      `const m = await import(${JSON.stringify(pathToFileURL(file).href)});\nconst v = typeof m.default === "function" ? (await m.default()).default : m.default;\nprocess.stdout.write(String(v));`,
    ],
    { encoding: "utf8" }
  );
}

describe("build-plugins.mjs renderer require shim", () => {
  let root: string;
  let pluginDir: string;

  beforeEach(() => {
    root = mkdtempSync(path.join(os.tmpdir(), "build-plugins-shim-"));
    pluginDir = path.join(root, "@acme", "shim");
    mkdirSync(path.join(pluginDir, "src", "pages"), { recursive: true });
    mkdirSync(path.join(pluginDir, "src", "lib"), { recursive: true });
    writeFileSync(path.join(pluginDir, "src", "lib", "probe.cjs"), CJS_PROBE);
    writeFileSync(
      path.join(pluginDir, "src", "pages", "probe.ts"),
      PROBE_REEXPORT
    );
    writeFileSync(
      path.join(pluginDir, "src", "renderer.ts"),
      `export default () => import("./pages/probe");\n`
    );
    // The page re-exports an untyped .cjs on purpose, so only main.ts is checked.
    writeHostPluginScaffold(pluginDir, "@acme/shim", {
      typecheckInclude: ["src/main.ts"],
    });
    runBuildPlugins(root);
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it.each([
    ["page", path.join("pages", "probe.js")],
    ["lazily loaded page chunk", "renderer.js"],
  ])(
    "resolves react, react-dom and react-dom/client for bundled CJS in the %s",
    (_tier, rel) => {
      expect(importDefault(path.join(pluginDir, "dist", rel))).toBe(
        "function,function,function"
      );
    }
  );
});
