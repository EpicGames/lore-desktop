// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import ts from "typescript";
import { describe, expect, it } from "vitest";

import type { Node } from "typescript";

const MAIN_SRC = path.resolve(__dirname, "../..");
const FACADE = "observability/observability.ts";

function mainSourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      return entry.name === "__tests__" ? [] : mainSourceFiles(full);
    }
    if (!/\.ts$/.test(entry.name) || /\.(test|d)\.ts$/.test(entry.name)) {
      return [];
    }
    return [full];
  });
}

function isInstalledProviderSpecifier(specifier: string): boolean {
  return /(^|\/)installedProvider(\.[cm]?[jt]s)?$/.test(specifier);
}

// An AST walk rather than a regex, so dynamic `import()` and `require()` of
// the provider count as imports too, and a mention in a comment does not.
function importersOfInstalledProvider(files: string[]): string[] {
  const importers: string[] = [];
  for (const file of files) {
    const source = ts.createSourceFile(
      file,
      readFileSync(file, "utf8"),
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TS
    );
    let imports = false;
    const check = (specifier: Node | undefined): void => {
      if (
        specifier &&
        ts.isStringLiteralLike(specifier) &&
        isInstalledProviderSpecifier(specifier.text)
      ) {
        imports = true;
      }
    };
    const visit = (node: Node): void => {
      if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
        check(node.moduleSpecifier);
      } else if (
        ts.isImportEqualsDeclaration(node) &&
        ts.isExternalModuleReference(node.moduleReference)
      ) {
        check(node.moduleReference.expression);
      } else if (
        ts.isCallExpression(node) &&
        (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
          (ts.isIdentifier(node.expression) &&
            node.expression.text === "require"))
      ) {
        check(node.arguments[0]);
      } else if (ts.isImportTypeNode(node)) {
        const arg = node.argument;
        if (ts.isLiteralTypeNode(arg)) check(arg.literal);
      }
      ts.forEachChild(node, visit);
    };
    ts.forEachChild(source, visit);
    if (imports) {
      importers.push(path.relative(MAIN_SRC, file).split(path.sep).join("/"));
    }
  }
  return importers;
}

describe("provider seam", () => {
  const files = mainSourceFiles(MAIN_SRC);

  it("scans the facade, so the assertion below cannot pass vacuously", () => {
    expect(
      files.map((f) => path.relative(MAIN_SRC, f).split(path.sep).join("/"))
    ).toContain(FACADE);
  });

  it("lets only the facade import installedProvider", () => {
    expect(importersOfInstalledProvider(files)).toEqual([FACADE]);
  });
});
