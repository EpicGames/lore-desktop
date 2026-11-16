// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { execFileSync } from "node:child_process";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import {
  FIXTURE_PACKAGE_JSON,
  linkTypedDeps,
  pluginFixture,
  removeTempDirs,
  silenceLog,
} from "./pluginFixture";
import { runBuild } from "../commands/build";

// Bundled as CommonJS, so each require() of an external goes through the
// banner's shim rather than an ESM import.
const CJS_PROBE = `module.exports = [
  typeof require("react").createElement,
  typeof require("react-dom").createPortal,
  typeof require("react-dom/client").createRoot,
].join(",");
`;

// The bundle is loaded by plain node, which resolves the externalized React
// specifiers through the fixture's node_modules links.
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

afterEach(() => {
  vi.restoreAllMocks();
});

describe("runBuild renderer require shim", () => {
  let pluginDir: string;

  beforeAll(async () => {
    silenceLog();
    pluginDir = pluginFixture({
      "package.json": FIXTURE_PACKAGE_JSON,
      [path.join("src", "main.ts")]: "export default {};\n",
      [path.join("src", "lib", "probe.cjs")]: CJS_PROBE,
      [path.join("src", "pages", "probe.ts")]:
        'export { default } from "../lib/probe.cjs";\n',
      [path.join("src", "renderer.ts")]:
        'export default () => import("./pages/probe");\n',
    });
    linkTypedDeps(pluginDir, ["react", "react-dom"]);
    await runBuild({
      command: "build",
      dir: pluginDir,
      help: false,
      typecheck: false,
    });
    vi.restoreAllMocks();

    return () => removeTempDirs();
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
