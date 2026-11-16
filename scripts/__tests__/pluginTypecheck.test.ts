// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import ts from "typescript";
import { describe, expect, it } from "vitest";

import { generateTsconfig } from "../../packages/plugin-sdk/src/cli/manifest";

const REPO_ROOT = path.resolve(__dirname, "..", "..");
const PLUGINS_DIR = path.join(REPO_ROOT, "packages", "plugins");
const BASE_TSCONFIG = path.join(PLUGINS_DIR, "tsconfig.base.json");

// The workspace glob is packages/plugins/*/*, which is also what
// typecheck:plugins runs over.
function inTreePluginDirs(): string[] {
  return readdirSync(PLUGINS_DIR, { withFileTypes: true })
    .filter((scope) => scope.isDirectory())
    .flatMap((scope) =>
      readdirSync(path.join(PLUGINS_DIR, scope.name), { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => path.join(PLUGINS_DIR, scope.name, entry.name))
    )
    .filter((dir) => existsSync(path.join(dir, "package.json")));
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      return entry.name === "__tests__" ? [] : sourceFiles(entryPath);
    }
    return /\.tsx?$/.test(entry.name) ? [entryPath] : [];
  });
}

function rawConfig(file: string): Record<string, unknown> {
  const { config, error } = ts.readConfigFile(file, ts.sys.readFile);
  if (error)
    throw new Error(ts.flattenDiagnosticMessageText(error.messageText, "\n"));
  return config as Record<string, unknown>;
}

function effectiveConfig(file: string): ts.ParsedCommandLine {
  const parsed = ts.getParsedCommandLineOfConfigFile(file, undefined, {
    ...ts.sys,
    onUnRecoverableConfigFileDiagnostic: (diagnostic) => {
      throw new Error(
        ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n")
      );
    },
  });
  if (!parsed) throw new Error(`could not parse ${file}`);
  return parsed;
}

// The base resolves paths against the extending plugin via ${configDir}; the
// standalone scaffold writes the same paths relative to itself.
function withoutConfigDir(patterns: unknown): unknown {
  return Array.isArray(patterns)
    ? patterns.map((p) => String(p).replace(/^\$\{configDir\}\//, ""))
    : patterns;
}

// Type-checks a plugin through its real tsconfig with one file's contents
// replaced in memory, so nothing on disk changes.
function diagnosticsWithOverride(
  pluginDir: string,
  file: string,
  contents: string
): readonly ts.Diagnostic[] {
  const parsed = effectiveConfig(path.join(pluginDir, "tsconfig.json"));
  const host = ts.createCompilerHost(parsed.options);
  const readFile = host.readFile.bind(host);
  host.readFile = (name) =>
    path.resolve(name) === file ? contents : readFile(name);
  const program = ts.createProgram(parsed.fileNames, parsed.options, host);
  return ts.getPreEmitDiagnostics(program);
}

const PLUGIN_CASES = inTreePluginDirs().map((dir) => [
  path.relative(PLUGINS_DIR, dir),
]);

describe("in-tree plugin type checking", () => {
  it("finds the in-tree plugins", () => {
    expect(PLUGIN_CASES.length).toBeGreaterThan(0);
  });

  // Out-of-tree plugins get these options inline from the scaffold, in-tree
  // plugins from the base; the two must not drift apart.
  it("keeps the shared base's options equal to the out-of-tree scaffold's", () => {
    const scaffold = ts.parseConfigFileTextToJson(
      "tsconfig.json",
      generateTsconfig()
    ).config as Record<string, unknown>;

    const base = rawConfig(BASE_TSCONFIG);
    expect(base.compilerOptions).toEqual(scaffold.compilerOptions);
    expect(withoutConfigDir(base.include)).toEqual(scaffold.include);
    expect(withoutConfigDir(base.exclude)).toEqual(scaffold.exclude);
  });

  it.each(PLUGIN_CASES)("%s extends the shared base", (rel) => {
    const file = path.join(PLUGINS_DIR, rel, "tsconfig.json");
    const extendsPath = rawConfig(file).extends;

    expect(typeof extendsPath).toBe("string");
    expect(path.resolve(path.dirname(file), extendsPath as string)).toBe(
      BASE_TSCONFIG
    );
  });

  // A plugin may add or tighten options, but not stop being a check-only,
  // bundler-resolution program over all of its source: that is how renderer
  // code went unchecked before.
  it.each(PLUGIN_CASES)("%s checks every non-test source file", (rel) => {
    const pluginDir = path.join(PLUGINS_DIR, rel);
    const parsed = effectiveConfig(path.join(pluginDir, "tsconfig.json"));

    expect(parsed.errors).toEqual([]);
    expect(parsed.options.noEmit).toBe(true);
    expect(parsed.options.moduleResolution).toBe(
      ts.ModuleResolutionKind.Bundler
    );
    expect(parsed.options.jsx).toBe(ts.JsxEmit.ReactJSX);

    const checked = new Set(parsed.fileNames.map((f) => path.resolve(f)));
    const unchecked = sourceFiles(path.join(pluginDir, "src")).filter(
      (f) => !checked.has(f)
    );
    expect(unchecked).toEqual([]);
  });

  // The file-list check above passes for a config that lists renderer files but
  // cannot resolve their imports; this proves an error there is reported.
  it.each(PLUGIN_CASES)(
    "%s reports a type error in renderer code",
    (rel) => {
      const pluginDir = path.join(PLUGINS_DIR, rel);
      const pagesDir = path.join(pluginDir, "src", "pages");
      const page = readdirSync(pagesDir).find((f) => f.endsWith(".tsx"));
      expect(page).toBeDefined();
      const pageFile = path.join(pagesDir, page as string);

      const diagnostics = diagnosticsWithOverride(
        pluginDir,
        pageFile,
        readFileSync(pageFile, "utf8") +
          `\nexport const notANumber: number = "renderer type error";\n`
      );

      expect(
        diagnostics.map((d) => [
          d.file && path.resolve(d.file.fileName),
          d.code,
        ])
      ).toEqual([[pageFile, 2322]]);
    },
    60_000
  );

  it("runs typecheck:plugins as part of pnpm typecheck", () => {
    const { scripts } = JSON.parse(
      readFileSync(path.join(REPO_ROOT, "package.json"), "utf8")
    ) as { scripts: Record<string, string> };

    expect(scripts.typecheck).toMatch(/\btypecheck:plugins\b/);
    expect(scripts["typecheck:plugins"]).toBeDefined();
  });
});
