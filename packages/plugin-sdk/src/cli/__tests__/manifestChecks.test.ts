// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { CliCommandError } from "../args";
import {
  MAIN_OUTPUT,
  assertDeclaredOutputs,
  assertEngineRange,
} from "../manifestChecks";

import type { PluginManifest } from "../../types";

const tempDirs: string[] = [];

function tempDir(prefix: string): string {
  const dir = mkdtempSync(path.join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function createSourceFile(pluginDir: string, relPath: string): void {
  const absPath = path.join(pluginDir, relPath);
  const dirPath = path.dirname(absPath);
  mkdirSync(dirPath, { recursive: true });
  writeFileSync(absPath, "", "utf8");
}

function manifest(overrides: Partial<PluginManifest> = {}): PluginManifest {
  return {
    id: "@acme/fixture",
    version: "1.2.3",
    enginesLore: ">=0.9.0-0 <1.0.0",
    main: "dist/main.js",
    access: [],
    trust: "verified",
    ...overrides,
  };
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("assertEngineRange", () => {
  it("passes for a valid semver range", () => {
    const pluginDir = tempDir("lore-manifest-");
    const m = manifest();
    expect(() => assertEngineRange(pluginDir, m)).not.toThrow();
  });

  it("throws CliCommandError for invalid range banana", () => {
    const pluginDir = tempDir("lore-manifest-");
    const m = manifest({ enginesLore: "banana" });
    expect(() => assertEngineRange(pluginDir, m)).toThrow(CliCommandError);
    expect(() => assertEngineRange(pluginDir, m)).toThrow('got "banana"');
    expect(() => assertEngineRange(pluginDir, m)).toThrow("engines.lore");
  });

  // `>=x` is a legal X-range, so the malformed case needs an alternative
  // semver cannot parse at all.
  it("throws CliCommandError when one alternative is not a range", () => {
    const pluginDir = tempDir("lore-manifest-");
    const m = manifest({ enginesLore: "^1.0.0 || not-a-range" });
    expect(() => assertEngineRange(pluginDir, m)).toThrow(CliCommandError);
    expect(() => assertEngineRange(pluginDir, m)).toThrow(
      'got "^1.0.0 || not-a-range"'
    );
  });
});

describe("assertDeclaredOutputs", () => {
  it("throws CliCommandError when main does not match expected path", () => {
    const pluginDir = tempDir("lore-manifest-");
    const m = manifest({ main: "lib/index.js" });
    expect(() => assertDeclaredOutputs(pluginDir, m)).toThrow(CliCommandError);
    expect(() => assertDeclaredOutputs(pluginDir, m)).toThrow("plugin.main");
    expect(() => assertDeclaredOutputs(pluginDir, m)).toThrow("lib/index.js");
    expect(() => assertDeclaredOutputs(pluginDir, m)).toThrow(MAIN_OUTPUT);
  });

  // The declared value is the exact name the host resolves, forward slashes
  // included: a Windows-style separator is a different string on every
  // platform, so it is refused there too rather than normalised.
  it("throws CliCommandError when main uses a backslash separator", () => {
    const pluginDir = tempDir("lore-manifest-");
    const m = manifest({ main: "dist\\main.js" });
    expect(() => assertDeclaredOutputs(pluginDir, m)).toThrow(CliCommandError);
    expect(() => assertDeclaredOutputs(pluginDir, m)).toThrow("plugin.main");
    expect(() => assertDeclaredOutputs(pluginDir, m)).toThrow(MAIN_OUTPUT);
  });

  it("throws CliCommandError when renderer uses a backslash separator", () => {
    const pluginDir = tempDir("lore-manifest-");
    createSourceFile(pluginDir, "src/renderer.tsx");
    const m = manifest({ renderer: "dist\\renderer.js" });
    expect(() => assertDeclaredOutputs(pluginDir, m)).toThrow(CliCommandError);
    expect(() => assertDeclaredOutputs(pluginDir, m)).toThrow(
      "plugin.renderer"
    );
  });

  it("throws CliCommandError when renderer source exists but renderer path is wrong", () => {
    const pluginDir = tempDir("lore-manifest-");
    createSourceFile(pluginDir, "src/renderer.tsx");
    const m = manifest({ renderer: "dist/ui.js" });
    expect(() => assertDeclaredOutputs(pluginDir, m)).toThrow(CliCommandError);
    expect(() => assertDeclaredOutputs(pluginDir, m)).toThrow(
      "plugin.renderer"
    );
    expect(() => assertDeclaredOutputs(pluginDir, m)).toThrow("dist/ui.js");
  });

  it("throws CliCommandError when renderer source exists but renderer is undefined", () => {
    const pluginDir = tempDir("lore-manifest-");
    createSourceFile(pluginDir, "src/renderer.tsx");
    const m = manifest({ renderer: undefined });
    expect(() => assertDeclaredOutputs(pluginDir, m)).toThrow(CliCommandError);
    expect(() => assertDeclaredOutputs(pluginDir, m)).toThrow(
      "plugin.renderer"
    );
    expect(() => assertDeclaredOutputs(pluginDir, m)).toThrow("got undefined");
  });

  it("throws CliCommandError when renderer is declared but source does not exist", () => {
    const pluginDir = tempDir("lore-manifest-");
    const m = manifest({ renderer: "dist/renderer.js" });
    expect(() => assertDeclaredOutputs(pluginDir, m)).toThrow(CliCommandError);
    expect(() => assertDeclaredOutputs(pluginDir, m)).toThrow(
      "neither src/renderer.ts nor src/renderer.tsx"
    );
  });

  it("passes when renderer source does not exist and renderer is undefined", () => {
    const pluginDir = tempDir("lore-manifest-");
    const m = manifest({ renderer: undefined });
    expect(() => assertDeclaredOutputs(pluginDir, m)).not.toThrow();
  });

  it("passes when renderer source exists (ts variant) and renderer path matches", () => {
    const pluginDir = tempDir("lore-manifest-");
    createSourceFile(pluginDir, "src/renderer.ts");
    const m = manifest({ renderer: "dist/renderer.js" });
    expect(() => assertDeclaredOutputs(pluginDir, m)).not.toThrow();
  });

  it("passes when renderer source exists (tsx variant) and renderer path matches", () => {
    const pluginDir = tempDir("lore-manifest-");
    createSourceFile(pluginDir, "src/renderer.tsx");
    const m = manifest({ renderer: "dist/renderer.js" });
    expect(() => assertDeclaredOutputs(pluginDir, m)).not.toThrow();
  });

  it("passes when main matches and no renderer source/declaration", () => {
    const pluginDir = tempDir("lore-manifest-");
    const m = manifest({ main: "dist/main.js", renderer: undefined });
    expect(() => assertDeclaredOutputs(pluginDir, m)).not.toThrow();
  });
});
