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
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { cliOnlyPackages } from "../cliOnlyDeps.cjs";

const REPO_ROOT = path.resolve(__dirname, "..", "..");
const SDK_NAME = "@lore-vcs/desktop-plugins-sdk";

// Bare-or-relative specifiers of value imports, requires and re-exports;
// `import type` is erased at build time and never loads anything.
const SPECIFIER =
  /(?:\bimport\s+(?!type\b)(?:[^;]*?\sfrom\s+)?|\bexport\s+(?!type\b)[^;]*?\sfrom\s+|\brequire\(|\bimport\()\s*["']([^"']+)["']/g;

const specifiersIn = (file: string) =>
  [...readFileSync(file, "utf8").matchAll(SPECIFIER)].map((m) => m[1]);

const packageName = (specifier: string) =>
  specifier
    .split("/")
    .slice(0, specifier.startsWith("@") ? 2 : 1)
    .join("/");

const sourceFiles = (dir: string): string[] =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter(
      (entry) =>
        entry.isFile() &&
        /\.tsx?$/.test(entry.name) &&
        !/\.test\.tsx?$/.test(entry.name) &&
        !entry.parentPath.split(path.sep).includes("__tests__")
    )
    .map((entry) => path.join(entry.parentPath, entry.name));

// Every file the built SDK entry reaches through relative requires.
const reachableSdkFiles = (entry: string) => {
  const seen = new Set<string>();
  const visit = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    for (const specifier of specifiersIn(file)) {
      if (specifier.startsWith(".")) {
        visit(path.resolve(path.dirname(file), specifier));
      }
    }
  };
  visit(entry);
  return seen;
};

describe("cliOnlyPackages", () => {
  let repo: string;

  const install = (
    dir: string,
    name: string,
    deps: string[] = [],
    optionalDeps: string[] = []
  ) => {
    const pkgDir = path.join(repo, dir, "node_modules", name);
    mkdirSync(pkgDir, { recursive: true });
    writeFileSync(
      path.join(pkgDir, "package.json"),
      JSON.stringify({
        name,
        version: "1.0.0",
        dependencies: Object.fromEntries(deps.map((d) => [d, "*"])),
        optionalDependencies: Object.fromEntries(
          optionalDeps.map((d) => [d, "*"])
        ),
      })
    );
  };

  beforeEach(() => {
    repo = mkdtempSync(path.join(os.tmpdir(), "cli-only-"));
    writeFileSync(
      path.join(repo, "package.json"),
      JSON.stringify({
        name: "app",
        dependencies: { "plugin-sdk": "*", updater: "*" },
      })
    );
    // plugin-sdk is loaded at runtime but carries its CLI's prompts and bundler.
    install(".", "plugin-sdk", ["prompts", "bundler", "zip"]);
    install(".", "zip");
    // Like pnpm: the CLI deps only resolve from inside plugin-sdk.
    install("node_modules/plugin-sdk", "prompts", ["prompt-core"]);
    install("node_modules/plugin-sdk", "bundler", [], ["bundler-darwin"]);
    install(".", "prompt-core", ["signal-exit", "shared"]);
    install(".", "signal-exit");
    install(".", "bundler-darwin");
    // updater's yaml parser uses its arg parser only in its CLI.
    install(".", "updater", ["yaml", "shared"]);
    install(".", "yaml", ["arg-parser"]);
    install(".", "arg-parser");
    install(".", "shared");
  });

  afterEach(() => {
    rmSync(repo, { recursive: true, force: true });
  });

  const roots = ["prompts", "bundler", "arg-parser"];

  it("returns what only the CLI roots reach, resolved from their parent", () => {
    expect(cliOnlyPackages(repo, roots)).toEqual([
      "arg-parser",
      "bundler",
      "bundler-darwin",
      "prompt-core",
      "prompts",
      "signal-exit",
    ]);
  });

  it("keeps a package a runtime dependency also uses", () => {
    const cliOnly = cliOnlyPackages(repo, roots);
    expect(cliOnly).not.toContain("shared");
    expect(cliOnly).not.toContain("zip");
    expect(cliOnly).not.toContain("yaml");
  });

  it("ignores a root that is not installed", () => {
    expect(cliOnlyPackages(repo, ["missing"])).toEqual([]);
  });
});

// cliOnlyDeps.cjs stops at its roots by name, so it cannot see a runtime code
// path start using one; that only fails in a packaged app, where the package
// is missing.
describe("CLI-only packages in this repo", () => {
  const cliOnly = new Set(cliOnlyPackages(REPO_ROOT));
  const appSources = ["src/main", "src/preload", "src/shared"].flatMap((dir) =>
    sourceFiles(path.join(REPO_ROOT, dir))
  );

  it("include the plugin SDK's CLI dependencies", () => {
    expect(cliOnly).toContain("esbuild");
    expect(cliOnly).toContain("@inquirer/input");
  });

  it("are not imported by main, preload or shared code", () => {
    const offenders = appSources.flatMap((file) =>
      specifiersIn(file)
        .filter((specifier) => cliOnly.has(packageName(specifier)))
        .map((specifier) => `${path.relative(REPO_ROOT, file)}: ${specifier}`)
    );
    expect(offenders).toEqual([]);
  });

  it("are not reached from the plugin SDK entries the main process loads", () => {
    // The plugin loader resolves the bare SDK for plugins; main code may
    // import subpaths too.
    const entries = new Set([SDK_NAME]);
    for (const file of appSources) {
      for (const specifier of specifiersIn(file)) {
        if (packageName(specifier) === SDK_NAME) entries.add(specifier);
      }
    }
    const requireFromRepo = createRequire(path.join(REPO_ROOT, "package.json"));
    const offenders: string[] = [];
    for (const entry of entries) {
      for (const file of reachableSdkFiles(requireFromRepo.resolve(entry))) {
        for (const specifier of specifiersIn(file)) {
          if (cliOnly.has(packageName(specifier))) {
            offenders.push(`${entry} -> ${path.basename(file)}: ${specifier}`);
          }
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});
