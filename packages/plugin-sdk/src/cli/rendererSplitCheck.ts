// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// esbuild inlines a lazily imported page silently if splitting is dropped or
// the import stops being dynamic, so the metafile is checked.

import path from "node:path";

import { CliCommandError } from "./args";

export interface SplitCheckMetafile {
  readonly outputs: Readonly<
    Record<string, { readonly inputs: Readonly<Record<string, unknown>> }>
  >;
}

// metafile is optional on esbuild's own result type, and a check that quietly
// skips when it is absent is the failure this exists to prevent.
export interface SplitCheckArgs {
  readonly metafile: SplitCheckMetafile | undefined;
  readonly baseDir: string;
  readonly entryOutputPath: string;
  readonly pagesDir: string;
}

function isInside(dir: string, candidate: string): boolean {
  const rel = path.relative(dir, candidate);
  return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
}

// metafile paths are relative to the working directory esbuild ran in, hence
// baseDir; non-file inputs a plugin invented (`namespace:thing`) resolve to
// something outside pagesDir and are ignored.
export function assertPagesAreSplitOut({
  metafile,
  baseDir,
  entryOutputPath,
  pagesDir,
}: SplitCheckArgs): void {
  if (metafile === undefined) {
    throw new CliCommandError(
      `esbuild returned no metafile for ${entryOutputPath}, so the ` +
        "page-splitting check cannot run."
    );
  }

  const entryAbsPath = path.resolve(entryOutputPath);
  const pagesAbsPath = path.resolve(pagesDir);

  const output = Object.entries(metafile.outputs).find(
    ([outputPath]) => path.resolve(baseDir, outputPath) === entryAbsPath
  );

  if (output === undefined) {
    throw new CliCommandError(
      `esbuild wrote no output at ${entryOutputPath}, so the page-splitting ` +
        "check cannot see the renderer entry."
    );
  }

  const inlined = Object.keys(output[1].inputs)
    .filter((input) => isInside(pagesAbsPath, path.resolve(baseDir, input)))
    .sort();

  if (inlined.length === 0) return;

  throw new CliCommandError(
    `${path.basename(entryOutputPath)} inlines page module(s) that must load ` +
      `from a separate chunk: ${inlined.join(", ")}. Keep esbuild splitting ` +
      "enabled and import pages with a dynamic import()."
  );
}
