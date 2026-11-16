// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";

import { createPackageWithOptions } from "@electron/asar";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  packagesInAsar,
  verifyLicenseNotice,
} from "../verifyLicenseNotice.cjs";

import type * as AsarModule from "@electron/asar";

// A fresh copy of @electron/asar whose `path` is the given implementation.
// asar lists and looks entries up through `path`, so this reproduces its
// Windows listing (`\node_modules\...`) and lookup on any runner.
const loadAsarWithPath = (pathModule: typeof path) => {
  const require = createRequire(__filename);
  const asarRoot = path.dirname(
    path.dirname(require.resolve("@electron/asar"))
  );
  const purge = () => {
    for (const key of Object.keys(require.cache)) {
      if (key.startsWith(asarRoot)) delete require.cache[key];
    }
  };
  const originalRequire = Module.prototype.require;
  Module.prototype.require = function (id: string) {
    if (id === "path" || id === "node:path") return pathModule;
    return originalRequire.call(this, id);
  } as typeof originalRequire;
  try {
    purge();
    return require("@electron/asar") as typeof AsarModule;
  } finally {
    Module.prototype.require = originalRequire;
    purge();
  }
};

describe("verifyLicenseNotice", () => {
  let root: string;
  let resources: string;

  const addPackage = (
    app: string,
    dir: string,
    name: string,
    version: string
  ) => {
    const pkgDir = path.join(app, dir);
    mkdirSync(pkgDir, { recursive: true });
    writeFileSync(
      path.join(pkgDir, "package.json"),
      JSON.stringify({ name, version })
    );
  };

  const writeNotice = (credited: string[]) => {
    writeFileSync(
      path.join(resources, "THIRD_PARTY_LICENSES.txt"),
      `MIT\n\nComponents covered by this license text:\n${credited
        .map((id) => `  - ${id}`)
        .join("\n")}\n`
    );
  };

  beforeEach(async () => {
    root = mkdtempSync(path.join(os.tmpdir(), "verify-notice-"));
    resources = path.join(root, "resources");
    mkdirSync(resources);
    writeFileSync(
      path.join(root, "licenses.config.json"),
      JSON.stringify({
        pnpm: { ignoredDependencies: [], ignoredPrefixes: ["@lore-vcs/"] },
      })
    );
    const app = path.join(root, "app");
    addPackage(app, "", "app", "1.0.0");
    addPackage(app, "node_modules/debug", "debug", "4.4.3");
    addPackage(app, "node_modules/debug/node_modules/ms", "ms", "2.1.3");
    addPackage(app, "node_modules/koffi", "koffi", "2.16.2");
    addPackage(app, "node_modules/@lore-vcs/sdk", "@lore-vcs/sdk", "0.12.0");
    // Not a package root: a nested package.json some packages ship in lib/.
    addPackage(app, "node_modules/debug/lib", "ignored", "0.0.0");
    await createPackageWithOptions(app, path.join(resources, "app.asar"), {
      unpackDir: "node_modules/koffi",
    });
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it("lists every package root in the archive, unpacked and nested ones too", () => {
    expect(
      [...packagesInAsar(path.join(resources, "app.asar"))].sort()
    ).toEqual([
      "@lore-vcs/sdk@0.12.0",
      "debug@4.4.3",
      "koffi@2.16.2",
      "ms@2.1.3",
    ]);
  });

  it("looks entries up the way asar lists them on Windows", async () => {
    // Packed only: an unpacked entry is read from disk with the host's
    // separators, which a Windows listing on a POSIX runner cannot satisfy.
    const archive = path.join(resources, "packed.asar");
    await createPackageWithOptions(path.join(root, "app"), archive, {});
    // Entries follow win32 rules; only `resolve` stays native so asar can open
    // the archive's own path on this runner.
    const win32Asar = loadAsarWithPath({
      ...path.win32,
      resolve: path.resolve,
    });
    expect(win32Asar.listPackage(archive, { isPack: false })[0]).toMatch(/^\\/);

    expect([...packagesInAsar(archive, win32Asar)].sort()).toEqual([
      "@lore-vcs/sdk@0.12.0",
      "debug@4.4.3",
      "koffi@2.16.2",
      "ms@2.1.3",
    ]);
  });

  it("passes when every third-party package is credited", () => {
    writeNotice(["debug 4.4.3", "ms 2.1.3", "koffi 2.16.2"]);
    expect(() => verifyLicenseNotice(resources, root)).not.toThrow();
  });

  it("names a shipped package the notice leaves out", () => {
    writeNotice(["debug 4.4.3", "koffi 2.16.2"]);
    expect(() => verifyLicenseNotice(resources, root)).toThrow(
      /\n {2}ms@2\.1\.3\n/
    );
  });

  it("requires the shipped version, not just the name", () => {
    writeNotice(["debug 4.4.3", "ms 2.1.2", "koffi 2.16.2"]);
    expect(() => verifyLicenseNotice(resources, root)).toThrow(/ms@2\.1\.3/);
  });
});
