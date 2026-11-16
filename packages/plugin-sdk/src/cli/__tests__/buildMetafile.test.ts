// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { pluginFixture, removeTempDirs, silenceLog } from "./pluginFixture";
import { buildOnce } from "../commands/build";

import type { Metafile } from "esbuild";

beforeEach(() => {
  silenceLog();
});

afterEach(() => {
  vi.restoreAllMocks();
  removeTempDirs();
});

// The host records each in-tree plugin's bundled packages for the app's
// third-party notice from these, so every tier has to report one.
describe("buildOnce onMetafile", () => {
  it("reports a metafile for the main tier, the pages and the renderer entry", async () => {
    const metafiles: Metafile[] = [];

    await buildOnce(pluginFixture(), {
      typecheck: false,
      minify: true,
      sourcemap: "external",
      onMetafile: (metafile) => {
        metafiles.push(metafile);
      },
    });

    const outputs = metafiles
      .flatMap((metafile) => Object.keys(metafile.outputs))
      .filter((output) => output.endsWith(".js"))
      .map((output) => output.split(path.sep).join("/"));

    expect(metafiles).toHaveLength(3);
    for (const bundle of ["/main.js", "/pages/home.js", "/renderer.js"]) {
      expect(outputs.some((output) => output.endsWith(bundle))).toBe(true);
    }
  });

  it("builds without a listener", async () => {
    await expect(
      buildOnce(pluginFixture(), {
        typecheck: false,
        minify: true,
        sourcemap: "external",
      })
    ).resolves.toBe("@acme/fixture");
  });
});
