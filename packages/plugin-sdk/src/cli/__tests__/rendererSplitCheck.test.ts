// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import path from "node:path";

import { describe, expect, it } from "vitest";

import { CliCommandError } from "../args";
import { assertPagesAreSplitOut } from "../rendererSplitCheck";

import type { SplitCheckMetafile } from "../rendererSplitCheck";

// esbuild writes metafile paths relative to the directory it ran in, with
// forward slashes on every platform; path.resolve normalises both.
const BASE_DIR = path.resolve("/work");
const PLUGIN_DIR = path.join(BASE_DIR, "plugin");
const ENTRY_OUTPUT = path.join(PLUGIN_DIR, "dist", "renderer.js");
const PAGES_DIR = path.join(PLUGIN_DIR, "src", "pages");

const ENTRY_KEY = "plugin/dist/renderer.js";
const CHUNK_KEY = "plugin/dist/chunks/home-ABCD1234.js";

function check(metafile: SplitCheckMetafile | undefined): void {
  assertPagesAreSplitOut({
    metafile,
    baseDir: BASE_DIR,
    entryOutputPath: ENTRY_OUTPUT,
    pagesDir: PAGES_DIR,
  });
}

function outputs(byOutput: Record<string, string[]>): SplitCheckMetafile {
  const result: Record<string, { inputs: Record<string, unknown> }> = {};
  for (const [output, inputs] of Object.entries(byOutput)) {
    const inputMap: Record<string, unknown> = {};
    for (const input of inputs) inputMap[input] = { bytesInOutput: 1 };
    result[output] = { inputs: inputMap };
  }
  return { outputs: result };
}

describe("assertPagesAreSplitOut", () => {
  it("passes when the entry has no page inputs", () => {
    expect(() =>
      check(
        outputs({
          [ENTRY_KEY]: ["plugin/src/renderer.tsx"],
          [CHUNK_KEY]: ["plugin/src/pages/home.tsx"],
        })
      )
    ).not.toThrow();
  });

  it("throws naming the page the entry inlined", () => {
    let error: unknown;
    try {
      check(
        outputs({
          [ENTRY_KEY]: ["plugin/src/renderer.tsx", "plugin/src/pages/home.tsx"],
        })
      );
    } catch (thrown) {
      error = thrown;
    }

    expect(error).toBeInstanceOf(CliCommandError);
    expect((error as Error).message).toContain("renderer.js");
    expect((error as Error).message).toContain("plugin/src/pages/home.tsx");
  });

  it("names every inlined page, sorted", () => {
    expect(() =>
      check(
        outputs({
          [ENTRY_KEY]: [
            "plugin/src/pages/settings.tsx",
            "plugin/src/renderer.tsx",
            "plugin/src/pages/home.tsx",
          ],
        })
      )
    ).toThrow(/pages\/home\.tsx, plugin\/src\/pages\/settings\.tsx/);
  });

  // A page nested under src/pages/ is page code too — flat-entry discovery
  // treats a subdirectory as shared code for the pages, and shared or not it
  // must not be in the entry.
  it("catches a page module nested below src/pages/", () => {
    expect(() =>
      check(
        outputs({
          [ENTRY_KEY]: ["plugin/src/pages/parts/table.tsx"],
        })
      )
    ).toThrow(/parts\/table\.tsx/);
  });

  it("ignores inputs outside the plugin's own pages directory", () => {
    expect(() =>
      check(
        outputs({
          [ENTRY_KEY]: [
            "plugin/src/renderer.tsx",
            "plugin/src/pages.tsx",
            "plugin/node_modules/dep/src/pages/thing.js",
            "some-esbuild-plugin:virtual",
          ],
        })
      )
    ).not.toThrow();
  });

  // A renamed output would otherwise make the check pass by looking at
  // nothing at all.
  it("throws when no output sits at the renderer entry's path", () => {
    expect(() => check(outputs({ [CHUNK_KEY]: [] }))).toThrow(
      /wrote no output at/
    );
  });

  // Dropping `metafile: true` from the build options must break the build, not
  // the check's coverage.
  it("throws when the build produced no metafile", () => {
    expect(() => check(undefined)).toThrow(/returned no metafile/);
  });
});
