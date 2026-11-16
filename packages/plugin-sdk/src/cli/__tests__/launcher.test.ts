// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { afterAll, describe, expect, it } from "vitest";

const PACKAGE_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../.."
);

const REAL_LAUNCHER = path.join(PACKAGE_ROOT, "bin", "lore-plugin.mjs");

// The launcher is copied into a throwaway tree whose sibling dist/ does not
// exist, so the unbuilt-SDK branch runs without touching the real dist/ that
// the build and the host's own gates depend on.
const sandboxes: string[] = [];

function sandboxLauncher(): string {
  const sandbox = mkdtempSync(path.join(tmpdir(), "lore-launcher-"));
  sandboxes.push(sandbox);

  const binDir = path.join(sandbox, "bin");
  mkdirSync(binDir);

  const copied = path.join(binDir, "lore-plugin.mjs");
  copyFileSync(REAL_LAUNCHER, copied);
  return copied;
}

afterAll(() => {
  for (const sandbox of sandboxes.splice(0)) {
    rmSync(sandbox, { recursive: true, force: true });
  }
});

describe("bin/lore-plugin.mjs", () => {
  it("exists on disk so pnpm can symlink it before postinstall", () => {
    expect(existsSync(REAL_LAUNCHER)).toBe(true);
  });

  describe("when dist/cli/index.mjs is missing", () => {
    const result = spawnSync(process.execPath, [sandboxLauncher()], {
      encoding: "utf8",
    });

    it("exits 1", () => {
      expect(result.error).toBeUndefined();
      expect(result.status).toBe(1);
    });

    it("explains that the SDK is unbuilt, not ERR_MODULE_NOT_FOUND", () => {
      expect(result.stderr).toContain("has not been built yet");
      expect(result.stderr).not.toContain("ERR_MODULE_NOT_FOUND");
    });

    it("names a command that fixes it", () => {
      expect(result.stderr).toContain("pnpm build:sdk");
      expect(result.stderr).toContain(
        "pnpm --filter @lore-vcs/desktop-plugins-sdk build"
      );
    });

    it("writes nothing to stdout", () => {
      expect(result.stdout).toBe("");
    });
  });
});
