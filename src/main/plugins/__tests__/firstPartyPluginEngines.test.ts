// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it, vi } from "vitest";

import { describeValidationFailure, validateEngine } from "../engineValidator";

vi.mock("electron", () => ({
  app: { getVersion: () => "0.0.0-test" },
}));

const repoRoot = process.cwd();

const hostVersion = (
  JSON.parse(readFileSync(join(repoRoot, "package.json"), "utf8")) as {
    version: string;
  }
).version;

// beforePack.js stamps nightlies as `<pkg.version>-nightly.<revision>`, and a
// prerelease sorts below its own release — so a range floored at the current
// minor (`>=0.9.0`) rejects `0.9.0-nightly.N` even though that build IS 0.9.0.
// Checking both forms is what forces a `-0` prerelease floor in the manifests.
const nightlyVersion = `${hostVersion}-nightly.1`;

// Mirrors pluginDiscovery.pushFrom: scope dirs prefixed `@`, and a top-level
// `plugin` field is what separates a mounted plugin from a support package.
function firstPartyManifests(): { id: string; enginesLore: string }[] {
  const root = join(repoRoot, "packages", "plugins");
  const found: { id: string; enginesLore: string }[] = [];

  for (const scope of readdirSync(root)) {
    if (!scope.startsWith("@")) continue;
    const scopeDir = join(root, scope);

    for (const name of readdirSync(scopeDir)) {
      const pkgPath = join(scopeDir, name, "package.json");
      if (!existsSync(pkgPath)) continue;
      const pkg = JSON.parse(readFileSync(pkgPath, "utf8")) as {
        name?: string;
        plugin?: unknown;
        engines?: { lore?: string };
      };
      if (typeof pkg.plugin !== "object" || pkg.plugin === null) continue;
      found.push({
        id: pkg.name ?? `${scope}/${name}`,
        enginesLore: pkg.engines?.lore ?? "",
      });
    }
  }

  return found;
}

const manifests = firstPartyManifests();

// A host version bump that outgrows a manifest's engines.lore range is silent:
// MainPluginRuntime logs the mismatch and skips the plugin, so its pages never
// dispatch and its tab simply stops rendering. Bumping 0.8.x -> 0.9.0 against
// "^0.8.0" is what removed the Branch Explorer tab.
describe("first-party plugin engines.lore", () => {
  // Without this the suite passes vacuously if the layout scan ever breaks —
  // the same silent-skip failure mode it exists to catch.
  it("finds the shipped first-party plugins", () => {
    expect(manifests.length).toBeGreaterThan(0);
  });

  it.each(manifests)(
    "$id accepts the host version and its nightly",
    ({ enginesLore }) => {
      for (const version of [hostVersion, nightlyVersion]) {
        const result = validateEngine(version, enginesLore);
        expect(result.ok ? null : describeValidationFailure(result)).toBeNull();
      }
    }
  );
});
