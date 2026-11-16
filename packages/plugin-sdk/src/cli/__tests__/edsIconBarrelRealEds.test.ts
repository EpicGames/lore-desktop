// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { build } from "esbuild";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { PLUGIN_EXTERNALS } from "../../externals";
import { edsIconBarrelPlugin } from "../esbuildPlugins";

// Against the workspace's real @epicgames/eds-react rather than a fake barrel:
// what is under test is that the emitted bundle imports off the host's barrel
// and inlines none of EDS, which only the real package can show. Driven through
// a real esbuild run because onResolve/onLoad only compose through its
// pipeline.
describe("edsIconBarrelPlugin against the real @epicgames/eds-react", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = mkdtempSync(path.join(os.tmpdir(), "eds-icon-barrel-"));
  });

  afterEach(() => {
    rmSync(tmpDir, { recursive: true, force: true });
  });

  async function bundleFull(source: string) {
    const entry = path.join(tmpDir, "entry.js");
    writeFileSync(entry, source, "utf-8");
    return build({
      entryPoints: [entry],
      bundle: true,
      write: false,
      format: "esm",
      platform: "browser",
      target: "es2022",
      absWorkingDir: process.cwd(),
      external: [...PLUGIN_EXTERNALS],
      plugins: [edsIconBarrelPlugin([__dirname])],
      logLevel: "silent",
      metafile: true,
    });
  }

  async function bundle(source: string): Promise<string> {
    const result = await bundleFull(source);
    return result.outputFiles.map((f) => f.text).join("\n");
  }

  function importsIconFromBarrel(out: string, icon: string): boolean {
    return new RegExp(
      `import\\s*\\{[^}]*\\b${icon}\\b[^}]*\\}\\s*from\\s*"@epicgames/eds-react"`
    ).test(out);
  }

  it("rewrites a default icon import to a named import off the barrel", async () => {
    const out = await bundle(
      `import MergeIcon from "@epicgames/eds-react/icons/MergeIcon";\nexport default MergeIcon;\n`
    );
    expect(importsIconFromBarrel(out, "MergeIcon")).toBe(true);
  });

  it("rewrites a named icon import too", async () => {
    const out = await bundle(
      `import { TrashIcon } from "@epicgames/eds-react/icons/TrashIcon";\nexport default TrashIcon;\n`
    );
    expect(importsIconFromBarrel(out, "TrashIcon")).toBe(true);
  });

  // The point of the barrel: no host-side per-icon knowledge.
  it("resolves an icon no first-party plugin imports", async () => {
    const out = await bundle(
      `import GhostIcon from "@epicgames/eds-react/icons/GhostIcon";\nexport default GhostIcon;\n`
    );
    expect(importsIconFromBarrel(out, "GhostIcon")).toBe(true);
  });

  it("leaves no icon subpath specifier in the output", async () => {
    const out = await bundle(
      `import CheckIcon from "@epicgames/eds-react/icons/CheckIcon";\nexport default CheckIcon;\n`
    );
    expect(out).not.toContain("@epicgames/eds-react/icons/");
  });

  it("bundles no EDS implementation or stylesheet", async () => {
    const result = await bundleFull(
      `import MergeIcon from "@epicgames/eds-react/icons/MergeIcon";\nexport default MergeIcon;\n`
    );

    expect(
      Object.keys(result.metafile.outputs).filter((f) => f.endsWith(".css"))
    ).toEqual([]);
    // createIcon is the wrapper an inlined icon would drag in.
    const js = result.outputFiles.map((f) => f.text).join("\n");
    expect(js).not.toContain("createIcon");
    expect(js).not.toContain("--eds_");
  });

  it("fails the build on an icon name EDS does not ship", async () => {
    await expect(
      bundle(
        `import Nope from "@epicgames/eds-react/icons/DefinitelyNotAnIcon";\nexport default Nope;\n`
      )
    ).rejects.toThrow(/is not an icon in @epicgames\/eds-react/);
  });

  it("fails the build on a nested icon subpath", async () => {
    await expect(
      bundle(
        `import Nope from "@epicgames/eds-react/icons/nested/MergeIcon";\nexport default Nope;\n`
      )
    ).rejects.toThrow(/Unsupported EDS icon specifier/);
  });

  // Resolves to a non-externalized dist/icons/index.js: would inline ~1000 icons.
  it("rejects the bare icons directory specifier", async () => {
    await expect(
      bundle(
        `import * as icons from "@epicgames/eds-react/icons";\nexport default icons;\n`
      )
    ).rejects.toThrow(/Unsupported EDS icon specifier/);
  });

  // Exists on disk but is not a barrel export, so a file check would accept it.
  it("rejects the icons barrel index, which exists on disk but is not exported", async () => {
    await expect(
      bundle(
        `import Nope from "@epicgames/eds-react/icons/index";\nexport default Nope;\n`
      )
    ).rejects.toThrow(/is not an icon in @epicgames\/eds-react/);
  });
});
