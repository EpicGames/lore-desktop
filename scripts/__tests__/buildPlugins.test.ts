// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  BUILD_PLUGINS_SCRIPT,
  runBuildPlugins,
  writeHostPluginScaffold,
} from "./hostPluginFixture";

describe("build-plugins.mjs", () => {
  let root: string;
  let pluginDir: string;
  let distDir: string;

  function writePlugin(pageSource = `export const HOME = "home";\n`): void {
    mkdirSync(path.join(pluginDir, "src", "pages"), { recursive: true });
    mkdirSync(path.join(pluginDir, "src", "widgets"), { recursive: true });
    writeFileSync(path.join(pluginDir, "src", "pages", "home.ts"), pageSource);
    writeFileSync(
      path.join(pluginDir, "src", "widgets", "clock.ts"),
      `export const CLOCK = "clock";\n`
    );
    writeFileSync(
      path.join(pluginDir, "src", "renderer.ts"),
      `export default () => import("./pages/home");\n`
    );
    writeHostPluginScaffold(pluginDir, "@acme/fixture");
  }

  function read(rel: string): string {
    return readFileSync(path.join(distDir, rel), "utf8");
  }

  beforeEach(() => {
    root = mkdtempSync(path.join(os.tmpdir(), "build-plugins-"));
    pluginDir = path.join(root, "@acme", "fixture");
    distDir = path.join(pluginDir, "dist");
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it("builds pages and ignores the removed src/widgets/ tier", () => {
    writePlugin();

    runBuildPlugins(root);

    expect(existsSync(path.join(distDir, "pages", "home.js"))).toBe(true);
    expect(existsSync(path.join(distDir, "widgets"))).toBe(false);
  });

  it("bundles the main tier into a single CommonJS dist/main.js", () => {
    writePlugin();

    runBuildPlugins(root);

    const main = read("main.js");
    expect(main).toContain('require("@lore-vcs/desktop-plugins-sdk")');
    expect(existsSync(path.join(distDir, "lib"))).toBe(false);
  });

  // The host serves in-tree plugin bundles through the dev server, maps
  // included; lore-plugin build leaves the comment out.
  it("links the renderer-tier sourcemaps", () => {
    writePlugin();

    runBuildPlugins(root);

    expect(read("renderer.js")).toContain(
      "//# sourceMappingURL=renderer.js.map"
    );
    expect(read(path.join("pages", "home.js"))).toContain(
      "//# sourceMappingURL=home.js.map"
    );
    expect(existsSync(path.join(distDir, "renderer.js.map"))).toBe(true);
  });

  it("fails the build on a type error and leaves dist/ unwritten", () => {
    writePlugin(`export const HOME: number = "home";\n`);

    expect(() => runBuildPlugins(root)).toThrow(/TS2322/);
    expect(existsSync(distDir)).toBe(false);
  });

  // The type check runs the typescript it resolves; under --root that must be
  // the repo's, not a module the pointed-at plugin ships.
  it("type-checks a --root plugin with the repo's typescript, not its own", () => {
    writePlugin();
    const marker = path.join(root, "plugin-typescript-ran");
    const fakeTs = path.join(pluginDir, "node_modules", "typescript");
    mkdirSync(fakeTs, { recursive: true });
    writeFileSync(
      path.join(fakeTs, "package.json"),
      JSON.stringify({ name: "typescript", version: "5.0.0", main: "index.js" })
    );
    writeFileSync(
      path.join(fakeTs, "index.js"),
      `require("node:fs").writeFileSync(${JSON.stringify(marker)}, "");\n`
    );

    runBuildPlugins(root);

    expect(existsSync(marker)).toBe(false);
    expect(existsSync(path.join(distDir, "main.js"))).toBe(true);
  });

  it("builds every plugin under the root", () => {
    writePlugin();
    const secondDir = path.join(root, "@acme", "second");
    mkdirSync(secondDir, { recursive: true });
    writeHostPluginScaffold(secondDir, "@acme/second");

    runBuildPlugins(root);

    expect(existsSync(path.join(distDir, "main.js"))).toBe(true);
    expect(existsSync(path.join(secondDir, "dist", "main.js"))).toBe(true);
  });

  // The script finds the SDK relative to itself, so a copy inside a fake repo
  // runs against whatever SDK source and build that repo holds.
  describe("SDK build freshness", () => {
    let fakeRepo: string;
    let script: string;
    let sourceFile: string;
    let buildModule: string;
    let stubRan: string;

    function run(): void {
      execFileSync(process.execPath, [script, "--root", root], {
        stdio: "pipe",
      });
    }

    beforeEach(() => {
      writePlugin();
      fakeRepo = path.join(root, "repo");
      mkdirSync(path.join(fakeRepo, "scripts"), { recursive: true });
      script = path.join(fakeRepo, "scripts", "build-plugins.mjs");
      copyFileSync(BUILD_PLUGINS_SCRIPT, script);
      copyFileSync(
        path.join(path.dirname(BUILD_PLUGINS_SCRIPT), "bundledPackages.mjs"),
        path.join(fakeRepo, "scripts", "bundledPackages.mjs")
      );

      const sdkDir = path.join(fakeRepo, "packages", "plugin-sdk");
      mkdirSync(path.join(sdkDir, "src", "__tests__"), { recursive: true });
      sourceFile = path.join(sdkDir, "src", "index.ts");
      writeFileSync(sourceFile, "export {};\n");
      buildModule = path.join(sdkDir, "dist", "cli", "commands", "build.mjs");
      mkdirSync(path.dirname(buildModule), { recursive: true });
      stubRan = path.join(root, "stub-build-once-ran");
      writeFileSync(
        buildModule,
        `import { writeFileSync } from "node:fs";\nexport async function buildOnce() { writeFileSync(${JSON.stringify(stubRan)}, ""); }\n`
      );
    });

    function setMtime(file: string, secondsAgo: number): void {
      const at = new Date(Date.now() - secondsAgo * 1000);
      utimesSync(file, at, at);
    }

    it("names build:sdk when the build is missing", () => {
      rmSync(buildModule);

      expect(run).toThrow(/build\.mjs not found\. Run `pnpm build:sdk` first/);
    });

    it("refuses an SDK build older than its source", () => {
      setMtime(buildModule, 60);
      setMtime(sourceFile, 10);

      expect(run).toThrow(/is newer than its build\. Run `pnpm build:sdk`/);
      expect(run).not.toThrow(/\n\s+at /);
      expect(existsSync(stubRan)).toBe(false);
    });

    it("builds with a current SDK build", () => {
      setMtime(sourceFile, 60);
      setMtime(buildModule, 10);

      run();

      expect(existsSync(stubRan)).toBe(true);
    });

    // Tests are not part of the build, so editing one leaves it current.
    it("ignores SDK test files", () => {
      setMtime(sourceFile, 60);
      setMtime(buildModule, 30);
      const testFile = path.join(
        path.dirname(sourceFile),
        "__tests__",
        "index.test.ts"
      );
      writeFileSync(testFile, "\n");
      setMtime(testFile, 10);

      run();

      expect(existsSync(stubRan)).toBe(true);
    });
  });

  it("refuses a plugin whose manifest does not declare dist/main.js", () => {
    writePlugin();
    const pkgPath = path.join(pluginDir, "package.json");
    const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
    pkg.plugin.main = "dist/index.js";
    writeFileSync(pkgPath, JSON.stringify(pkg));

    expect(() => runBuildPlugins(root)).toThrow(/"plugin\.main" must be/);
  });
});
