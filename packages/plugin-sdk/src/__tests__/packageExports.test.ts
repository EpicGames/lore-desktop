// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

// A new SDK entry point has to be registered in both `exports` and
// `typesVersions`. Missing the latter leaves `require`-condition consumers
// resolving stale or absent types, which no unit test of the entry itself
// would catch.
interface ConditionalExport {
  import: { types: string; default: string };
  require: { types: string; default: string };
}

const packageRoot = fileURLToPath(new URL("../../", import.meta.url));

const pkg = JSON.parse(
  readFileSync(path.join(packageRoot, "package.json"), "utf8")
) as {
  main?: string;
  types?: string;
  exports: Record<string, ConditionalExport>;
  typesVersions: Record<string, Record<string, string[]>>;
  repository?: { type: string; url: string; directory: string };
  engines?: { node?: string };
  files?: string[];
  private?: boolean;
  scripts?: Record<string, string>;
  license?: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
};

const exportKeys = Object.keys(pkg.exports);
const subpathKeys = exportKeys.filter((key) => key !== ".");
const typesVersionKeys = Object.keys(pkg.typesVersions["*"]);

function resolvedFiles(entry: ConditionalExport): string[] {
  return [
    entry.import.types,
    entry.import.default,
    entry.require.types,
    entry.require.default,
  ];
}

function nestedStrings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(nestedStrings);
  if (typeof value === "object" && value !== null) {
    return Object.entries(value).flatMap(([key, child]) => [
      key,
      ...nestedStrings(child),
    ]);
  }
  return [];
}

// The scaffolder is built and shipped under dist/cli but no exports key reaches
// it. That sealing is what keeps scaffolder internals out of plugin authors'
// autocomplete, and a wildcard pattern anywhere in the map would undo it
// without any other test noticing.
const PUBLIC_ENTRY_POINTS = [
  ".",
  "./externals",
  "./manifest",
  "./react",
  "./renderer",
];

describe("plugin-sdk exports map", () => {
  it("publishes exactly the five public entry points", () => {
    expect(exportKeys.slice().sort()).toEqual(PUBLIC_ENTRY_POINTS);
  });

  it("contains no wildcard pattern", () => {
    const withWildcard = nestedStrings(pkg.exports).filter((entry) =>
      entry.includes("*")
    );
    expect(withWildcard).toEqual([]);
  });

  it("never references the CLI", () => {
    const referencingCli = nestedStrings(pkg.exports).filter((entry) =>
      entry.toLowerCase().includes("cli")
    );
    expect(referencingCli).toEqual([]);
  });

  it("keeps the CLI out of typesVersions, main and types", () => {
    const entries = [
      ...nestedStrings(pkg.typesVersions),
      ...nestedStrings(pkg.main),
      ...nestedStrings(pkg.types),
    ];
    expect(entries.filter((e) => e.toLowerCase().includes("cli"))).toEqual([]);
  });
});

describe("package.json exports map", () => {
  it("declares the ./manifest entry", () => {
    expect(exportKeys).toContain("./manifest");
  });

  it.each(exportKeys)(
    "%s resolves all four conditions under ./dist/",
    (key) => {
      for (const value of resolvedFiles(pkg.exports[key])) {
        expect(typeof value).toBe("string");
        expect(value.startsWith("./dist/")).toBe(true);
      }
    }
  );

  // `pretest` builds the SDK, so a missing file here means tsdown's entry
  // glob did not pick the source up, not a stale checkout.
  it.each(exportKeys)("%s points at files tsdown emitted", (key) => {
    for (const value of resolvedFiles(pkg.exports[key])) {
      expect(existsSync(path.join(packageRoot, value)), value).toBe(true);
    }
  });

  it("keeps every typesVersions key in step with an exports key", () => {
    expect(typesVersionKeys.length).toBeGreaterThan(0);
    for (const key of typesVersionKeys) {
      expect(exportKeys).toContain(`./${key}`);
    }
  });

  it.each(subpathKeys)(
    "%s has a typesVersions entry matching its require types",
    (key) => {
      const shortKey = key.slice("./".length);
      expect(typesVersionKeys).toContain(shortKey);
      expect(pkg.typesVersions["*"][shortKey]).toEqual([
        pkg.exports[key].require.types.slice("./".length),
      ]);
    }
  );
});

// Collects every bare specifier reachable from an emitted ESM file through
// relative imports. `unbundle` keeps one output per source, so the graph walk
// mirrors what a bundler would pull into a consumer.
function bareSpecifiersReachableFrom(entryFile: string): string[] {
  const seen: Record<string, true> = Object.create(null);
  const bare: Record<string, true> = Object.create(null);
  const queue = [entryFile];
  const specifierPattern = /(?:from|import)\s*["']([^"']+)["']/g;

  while (queue.length > 0) {
    const file = queue.pop() as string;
    if (seen[file]) continue;
    seen[file] = true;
    const source = readFileSync(file, "utf8");
    for (const match of source.matchAll(specifierPattern)) {
      const specifier = match[1];
      if (specifier.startsWith(".")) {
        queue.push(path.resolve(path.dirname(file), specifier));
      } else {
        bare[specifier] = true;
      }
    }
  }
  return Object.keys(bare).sort();
}

describe("root entry stays renderer-safe", () => {
  // The root entry is aliased into the renderer bundle. parseManifest and
  // validateEngine must only be reachable through ./manifest, otherwise the
  // renderer build drags in fs and semver.
  it("does not reach fs, path or semver from dist/index.mjs", () => {
    const reachable = bareSpecifiersReachableFrom(
      path.join(packageRoot, pkg.exports["."].import.default)
    );
    expect(reachable).not.toContain("fs");
    expect(reachable).not.toContain("node:fs");
    expect(reachable).not.toContain("path");
    expect(reachable).not.toContain("node:path");
    expect(reachable).not.toContain("semver");
  });

  it("reaches semver and fs only through ./manifest", () => {
    const reachable = bareSpecifiersReachableFrom(
      path.join(packageRoot, pkg.exports["./manifest"].import.default)
    );
    expect(reachable).toEqual(expect.arrayContaining(["fs", "semver"]));
  });
});

describe("publish metadata", () => {
  it("declares repository with lore type and package directory", () => {
    expect(pkg.repository).toEqual({
      type: "git",
      url: "https://github.com/EpicGames/lore-desktop.git",
      directory: "packages/plugin-sdk",
    });
  });

  it("declares Node.js engine requirement", () => {
    expect(pkg.engines?.node).toBe("^22.23.4 || >=24.22.2");
  });

  it("includes necessary files for distribution", () => {
    expect(pkg.files).toContain("dist");
    expect(pkg.files).toContain("bin");
    expect(pkg.files).toContain("README.md");
    expect(existsSync(path.join(packageRoot, "README.md"))).toBe(true);
  });

  it("remains public (private not set)", () => {
    expect(pkg.private).toBeUndefined();
  });

  it("has prepublishOnly build step", () => {
    expect(typeof pkg.scripts?.prepublishOnly).toBe("string");
    expect(pkg.scripts?.prepublishOnly?.length).toBeGreaterThan(0);
  });

  it("declares the MIT license of the repository", () => {
    expect(pkg.license).toBe("MIT");
  });

  // CLI loads author's TypeScript dynamically; SDK must not drag compiler into plugin installs.
  it("restricts TypeScript to devDependencies", () => {
    expect(pkg.devDependencies?.typescript).toBeDefined();
    expect(pkg.dependencies?.typescript).toBeUndefined();
  });
});
