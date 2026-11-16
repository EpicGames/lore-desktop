// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { runBuild } from "../commands/build";

import type * as EsbuildPlugins from "../esbuildPlugins";

// Inside the workspace the SDK's own install always finds the repo's
// @epicgames/eds-react and typescript, so the unresolvable cases cannot be
// reached without taking that search path away. The plugin's temp dir has
// neither in any ancestor.
vi.mock("../esbuildPlugins", async (importOriginal) => {
  const original = await importOriginal<typeof EsbuildPlugins>();
  return { ...original, sdkPackageDir: () => undefined };
});

const PACKAGE_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../.."
);

const PACKAGE_JSON = `${JSON.stringify(
  {
    name: "@acme/icons",
    version: "0.0.1",
    engines: { lore: ">=0.9.0-0 <1.0.0" },
    plugin: {
      main: "dist/main.js",
      renderer: "dist/renderer.js",
      access: [],
    },
  },
  null,
  2
)}\n`;

const MAIN_TS = "export default {};\n";

const RENDERER_TSX = `import PlusIcon from "@epicgames/eds-react/icons/PlusIcon";
import { Typo } from "@epicgames/eds-react/icons/Typo";

export default function Icons() {
  return (
    <>
      <PlusIcon />
      <Typo />
    </>
  );
}
`;

let pluginDir: string;

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  pluginDir = mkdtempSync(path.join(tmpdir(), "lore-build-icons-"));
  for (const [rel, contents] of Object.entries({
    "package.json": PACKAGE_JSON,
    [path.join("src", "main.ts")]: MAIN_TS,
    [path.join("src", "renderer.tsx")]: RENDERER_TSX,
  })) {
    const absPath = path.join(pluginDir, rel);
    mkdirSync(path.dirname(absPath), { recursive: true });
    writeFileSync(absPath, contents, "utf8");
  }
  const scopeDir = path.join(pluginDir, "node_modules", "@lore-vcs");
  mkdirSync(scopeDir, { recursive: true });
  symlinkSync(PACKAGE_ROOT, path.join(scopeDir, "desktop-plugins-sdk"), "dir");
});

afterEach(() => {
  vi.restoreAllMocks();
  rmSync(pluginDir, { recursive: true, force: true });
});

describe("runBuild with no @epicgames/eds-react resolvable", () => {
  it("builds, rewrites the icons on trust and warns with their names", async () => {
    const stderr = vi.spyOn(console, "error").mockImplementation(() => {});

    await runBuild({
      command: "build",
      dir: pluginDir,
      help: false,
      typecheck: false,
    });

    const renderer = readFileSync(
      path.join(pluginDir, "dist", "renderer.js"),
      "utf8"
    );
    expect(renderer).toMatch(/from ?"@epicgames\/eds-react"/);
    expect(renderer).not.toContain("@epicgames/eds-react/icons/");

    const warnings = stderr.mock.calls.map((call) => String(call[0]));
    expect(warnings).toEqual([
      "[lore-plugin] warning: could not verify 2 EDS icon import(s) " +
        "(@epicgames/eds-react not found): PlusIcon, Typo",
    ]);
  });
});

// The compiler is looked for along the same search path as EDS, so with the
// SDK's install mocked away this fixture — which installs only the SDK — has
// no copy to find.
describe("runBuild with no typescript resolvable", () => {
  it("names the devDependency and writes no dist/", async () => {
    await expect(
      runBuild({
        command: "build",
        dir: pluginDir,
        help: false,
        typecheck: true,
      })
    ).rejects.toThrow(/typescript is not installed/);

    expect(existsSync(path.join(pluginDir, "dist"))).toBe(false);
  });
});
