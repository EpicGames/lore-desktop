// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { type PluginSource } from "../../types";
import { parseManifest } from "../parseManifest";

let tmpRoot: string;

beforeEach(() => {
  tmpRoot = path.join(
    os.tmpdir(),
    `sdk-manifest-${Date.now()}-${Math.random().toString(36).slice(2)}`
  );
  mkdirSync(tmpRoot, { recursive: true });
});

afterEach(() => {
  rmSync(tmpRoot, { recursive: true, force: true });
});

function writePkg(pkg: Record<string, unknown>) {
  writeFileSync(path.join(tmpRoot, "package.json"), JSON.stringify(pkg));
}

function writePlugin(plugin: Record<string, unknown>) {
  writePkg({
    name: "@urc/demo",
    version: "0.1.0",
    engines: { lore: "^0.1.0" },
    plugin: { main: "dist/main.js", ...plugin },
  });
}

const TRUST_BY_SOURCE: [PluginSource, string][] = [
  ["bundled", "verified"],
  ["dev", "verified"],
  ["user", "unsigned"],
];

describe("parseManifest", () => {
  it.each(TRUST_BY_SOURCE)(
    "derives trust from source=%s as %s",
    (source, trust) => {
      writePlugin({ access: ["call:app.versions"] });
      const result = parseManifest(tmpRoot, source);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.manifest.id).toBe("@urc/demo");
      expect(result.manifest.main).toBe("dist/main.js");
      expect(result.manifest.access).toEqual(["call:app.versions"]);
      expect(result.manifest.trust).toBe(trust);
    }
  );

  it("reports a missing package.json", () => {
    const result = parseManifest(tmpRoot, "bundled");
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.kind).toBe("missing-package-json");
  });

  it("rejects an unscoped name", () => {
    writePkg({
      name: "not-scoped",
      version: "0.1.0",
      engines: { lore: "^0.1.0" },
      plugin: { main: "dist/main.js" },
    });
    const result = parseManifest(tmpRoot, "bundled");
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.kind).toBe("invalid-name");
  });

  it("rejects plugin.contributes and points at provide()", () => {
    writePlugin({ contributes: { pages: [] } });
    const result = parseManifest(tmpRoot, "bundled");
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.kind).toBe("unknown-field");
    if (result.error.kind !== "unknown-field") return;
    expect(result.error.field).toBe("plugin.contributes");
    expect(result.error.hint).toContain("provide()");
  });

  it("surfaces the offending entry and reason for an invalid grant", () => {
    writePlugin({ access: ["bogus:x"] });
    const result = parseManifest(tmpRoot, "bundled");
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.kind).toBe("invalid-access");
    if (result.error.kind !== "invalid-access") return;
    expect(result.error.entry).toBe("bogus:x");
    expect(result.error.reason).toBe('unknown verb "bogus"');
  });
});
