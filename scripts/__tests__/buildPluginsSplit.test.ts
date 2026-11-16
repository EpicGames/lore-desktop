// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { runBuildPlugins, writeHostPluginScaffold } from "./hostPluginFixture";

const PAGE_MARKER = "host-split-page-marker";

describe("build-plugins.mjs renderer-entry code splitting", () => {
  let root: string;
  let pluginDir: string;
  let distDir: string;

  function writePlugin(rendererSource: string): void {
    mkdirSync(path.join(pluginDir, "src", "pages"), { recursive: true });
    writeFileSync(
      path.join(pluginDir, "src", "pages", "home.ts"),
      `export default function home() { return "${PAGE_MARKER}"; }\n`
    );
    writeFileSync(path.join(pluginDir, "src", "renderer.ts"), rendererSource);
    writeHostPluginScaffold(pluginDir, "@acme/split");
  }

  function build(): void {
    runBuildPlugins(root);
  }

  function chunkFiles(): string[] {
    return readdirSync(path.join(distDir, "chunks")).filter((f) =>
      f.endsWith(".js")
    );
  }

  beforeEach(() => {
    root = mkdtempSync(path.join(os.tmpdir(), "build-plugins-split-"));
    pluginDir = path.join(root, "@acme", "split");
    distDir = path.join(pluginDir, "dist");
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it("emits a lazily imported page as a chunk, not inside renderer.js", () => {
    writePlugin(`export const load = () => import("./pages/home");\n`);

    build();

    const renderer = readFileSync(path.join(distDir, "renderer.js"), "utf8");
    expect(renderer).not.toContain(PAGE_MARKER);
    expect(renderer).toMatch(/import\("\.\/chunks\/[^"]+\.js"\)/);
    const withPage = chunkFiles().filter((f) =>
      readFileSync(path.join(distDir, "chunks", f), "utf8").includes(
        PAGE_MARKER
      )
    );
    expect(withPage).toHaveLength(1);
  });

  it("removes a stale chunk on rebuild", () => {
    writePlugin(`export const load = () => import("./pages/home");\n`);
    mkdirSync(path.join(distDir, "chunks"), { recursive: true });
    writeFileSync(path.join(distDir, "chunks", "stale-OLD.js"), "stale\n");

    build();

    expect(existsSync(path.join(distDir, "chunks", "stale-OLD.js"))).toBe(
      false
    );
  });

  it.each([["dist"], [path.join("dist", "chunks")]])(
    "refuses a symlinked %s and leaves the link target untouched",
    (rel) => {
      writePlugin(`export const load = () => import("./pages/home");\n`);
      const outside = path.join(root, "outside");
      mkdirSync(path.join(outside, "chunks"), { recursive: true });
      writeFileSync(path.join(outside, "chunks", "keep.js"), "keep\n");
      writeFileSync(path.join(outside, "keep.js"), "keep\n");
      mkdirSync(path.dirname(path.join(pluginDir, rel)), { recursive: true });
      symlinkSync(outside, path.join(pluginDir, rel), "dir");

      expect(build).toThrow(/is a symbolic link; refusing to build/);
      expect(readdirSync(outside).sort()).toEqual(["chunks", "keep.js"]);
      expect(readdirSync(path.join(outside, "chunks"))).toEqual(["keep.js"]);
    }
  );

  it("fails the build when the renderer entry imports a page statically", () => {
    writePlugin(
      `import home from "./pages/home";\nexport const load = () => home;\n`
    );

    expect(build).toThrow(/inlines page module/);
  });
});
