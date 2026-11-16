// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { runBuildPlugins, writeHostPluginScaffold } from "./hostPluginFixture";

// Minifying renames a local binding but, with keepNames, still records the
// function's own name as a string.
const PAGE_TS = `export default function MinifyProbePage(input: string) {
  const unminifiedPageBinding = input.split(",");
  return unminifiedPageBinding.length;
}
`;

const RENDERER_TS = `export default function RendererProbe(input: string) {
  const unminifiedRendererBinding = input.split(",");
  return import("./pages/probe").then((m) =>
    m.default(unminifiedRendererBinding.join(","))
  );
}
`;

describe("build-plugins.mjs renderer minification", () => {
  let root: string;
  let distDir: string;

  function read(rel: string): string {
    return readFileSync(path.join(distDir, rel), "utf8");
  }

  beforeAll(() => {
    root = mkdtempSync(path.join(os.tmpdir(), "build-plugins-minify-"));
    const pluginDir = path.join(root, "@acme", "minify");
    distDir = path.join(pluginDir, "dist");
    mkdirSync(path.join(pluginDir, "src", "pages"), { recursive: true });
    writeFileSync(path.join(pluginDir, "src", "pages", "probe.ts"), PAGE_TS);
    writeFileSync(path.join(pluginDir, "src", "renderer.ts"), RENDERER_TS);
    writeHostPluginScaffold(pluginDir, "@acme/minify");
    runBuildPlugins(root);
  });

  afterAll(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it("minifies a flat page bundle and keeps its function name", () => {
    const page = read(path.join("pages", "probe.js"));
    expect(page).not.toContain("unminifiedPageBinding");
    expect(page).toContain('"MinifyProbePage"');
  });

  it("minifies the renderer entry and keeps its function name", () => {
    const renderer = read("renderer.js");
    expect(renderer).not.toContain("unminifiedRendererBinding");
    expect(renderer).toContain('"RendererProbe"');
  });

  it("minifies the split page chunk and keeps its function name", () => {
    const withPage = readdirSync(path.join(distDir, "chunks"))
      .filter((f) => f.endsWith(".js"))
      .map((f) => read(path.join("chunks", f)))
      .filter((source) => source.includes('"MinifyProbePage"'));
    expect(withPage).toHaveLength(1);
    expect(withPage[0]).not.toContain("unminifiedPageBinding");
  });
});
