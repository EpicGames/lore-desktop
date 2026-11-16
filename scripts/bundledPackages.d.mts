// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type { Plugin } from "vite";

export interface BundledPackage {
  name: string;
  version: string;
  path: string;
}

export const MANIFEST_DIR: string;
export const SHIPPED_FILE: string;
export function packageRootOf(file: string): string | null;
export function packagesForFiles(
  files: readonly string[],
  repoRoot: string
): BundledPackage[];
export function filesFromRollupBundle(
  bundle: Record<
    string,
    { type: string; modules?: Record<string, { renderedLength: number }> }
  >
): string[];
export function filesFromMetafile(
  metafile: {
    outputs: Record<
      string,
      { inputs: Record<string, { bytesInOutput: number }> }
    >;
  },
  cwd: string
): string[];
export function writeManifest(
  repoRoot: string,
  source: string,
  packages: readonly BundledPackage[]
): void;
export function clearManifests(repoRoot: string, subdir: string): void;
export function readManifests(repoRoot: string): {
  sources: string[];
  packages: BundledPackage[];
};
export function bundledPackagesPlugin(source: string, repoRoot: string): Plugin;
export function bundledWorkerPackagesPlugin(
  source: string,
  repoRoot: string
): Plugin;
