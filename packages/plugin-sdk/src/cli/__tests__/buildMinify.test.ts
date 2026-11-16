// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { readdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  FIXTURE_PACKAGE_JSON,
  pluginFixture,
  removeTempDirs,
  silenceLog,
} from "./pluginFixture";
import { runBuild } from "../commands/build";
import { runDev } from "../commands/dev";

import type { WatchFn } from "../commands/dev";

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

const noWatch: WatchFn = () => ({ close: vi.fn() });

function probeFixture(): string {
  return pluginFixture({
    "package.json": FIXTURE_PACKAGE_JSON,
    [path.join("src", "main.ts")]: "export default {};\n",
    [path.join("src", "pages", "probe.ts")]: PAGE_TS,
    [path.join("src", "renderer.ts")]: RENDERER_TS,
  });
}

interface RendererTierBundles {
  readonly page: string;
  readonly renderer: string;
  readonly pageChunk: string;
}

function rendererTierBundles(pluginDir: string): RendererTierBundles {
  const distDir = path.join(pluginDir, "dist");
  const read = (rel: string): string =>
    readFileSync(path.join(distDir, rel), "utf8");
  const pageChunks = readdirSync(path.join(distDir, "chunks"))
    .filter((f) => f.endsWith(".js"))
    .map((f) => read(path.join("chunks", f)))
    .filter((source) => source.includes("MinifyProbePage"));
  expect(pageChunks).toHaveLength(1);

  return {
    page: read(path.join("pages", "probe.js")),
    renderer: read("renderer.js"),
    pageChunk: pageChunks[0],
  };
}

function expectMinified(bundles: RendererTierBundles): void {
  expect(bundles.page).not.toContain("unminifiedPageBinding");
  expect(bundles.page).toContain('"MinifyProbePage"');
  expect(bundles.pageChunk).not.toContain("unminifiedPageBinding");
  expect(bundles.pageChunk).toContain('"MinifyProbePage"');
  expect(bundles.renderer).not.toContain("unminifiedRendererBinding");
  expect(bundles.renderer).toContain('"RendererProbe"');
}

function expectUnminified(bundles: RendererTierBundles): void {
  expect(bundles.page).toContain("unminifiedPageBinding");
  expect(bundles.pageChunk).toContain("unminifiedPageBinding");
  expect(bundles.renderer).toContain("unminifiedRendererBinding");
}

beforeEach(silenceLog);

afterEach(() => {
  vi.restoreAllMocks();
  removeTempDirs();
});

describe("renderer-tier minification", () => {
  it("build minifies every renderer-tier bundle and keeps function names", async () => {
    const pluginDir = probeFixture();

    await runBuild({
      command: "build",
      dir: pluginDir,
      help: false,
      typecheck: false,
    });

    expectMinified(rendererTierBundles(pluginDir));
  });

  it("dev leaves the renderer-tier bundles unminified, on start and on rebuild", async () => {
    const pluginDir = probeFixture();

    const session = await runDev(
      { command: "dev", dir: pluginDir, help: false, typecheck: false },
      { watch: noWatch }
    );

    try {
      expectUnminified(rendererTierBundles(pluginDir));
      rmSync(path.join(pluginDir, "dist"), { recursive: true });

      await session.rebuild();

      expectUnminified(rendererTierBundles(pluginDir));
    } finally {
      session.close();
    }
  });
});
