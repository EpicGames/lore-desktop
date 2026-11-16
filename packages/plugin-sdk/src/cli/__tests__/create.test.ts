// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { nextSteps } from "../commands/create";
import { userPluginsDir } from "../target";

const TARGET = "/plugins/@acme/my-plugin";
const WORKSPACE = "/repo";

function numbered(lines: readonly string[]): number[] {
  return lines.flatMap((line) => {
    const match = /^\s+(\d+)\. /.exec(line);
    return match ? [Number(match[1])] : [];
  });
}

describe("nextSteps outside a workspace", () => {
  const lines = nextSteps(TARGET, undefined);
  const text = lines.join("\n");

  it("numbers the steps without a gap or repeat", () => {
    expect(numbered(lines)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("starts in the scaffolded directory", () => {
    expect(text).toContain(`cd ${TARGET}`);
  });

  // The scaffold's scripts are what the author types; they wrap the bin the SDK
  // dependency installs, so nothing should send the author to a global install.
  // `pnpm pack` is pnpm's own tarball command, hence `package`.
  it("runs build and pack through the plugin's own scripts", () => {
    expect(text).toContain("pnpm install");
    expect(text).toContain("pnpm build");
    expect(text).toContain("pnpm dev");
    expect(text).toContain("pnpm package");
    // \b: "pnpm package" is fine; the pnpm built-in "pnpm pack" is not.
    expect(text).not.toMatch(/pnpm pack\b/);
    expect(text).not.toContain("npm i -g");
    expect(text).not.toContain("pnpm exec");
  });

  // Naming the underlying commands is what lets an author find them in the
  // SDK's own README and in `--help`.
  it("names the bin commands the scripts wrap", () => {
    expect(text).toContain("lore-plugin build");
    expect(text).toContain("lore-plugin dev");
    expect(text).toContain("lore-plugin pack");
  });

  it("points at the Plugins screen and names the install location", () => {
    expect(text).toContain("Plugins screen");
    expect(text).toContain("Add plugin → zip");
    expect(text).toContain(userPluginsDir());
  });

  // The scaffold has its own `pnpm dev` script; the workspace-only command is
  // the host's `pnpm dev -- <repo>`, which has no repo root to point at here.
  it("does not mention the workspace-only commands", () => {
    expect(text).not.toContain("pnpm build:plugins");
    expect(text).not.toContain("pnpm dev --");
  });
});

describe("nextSteps inside the workspace", () => {
  const lines = nextSteps(TARGET, WORKSPACE);
  const text = lines.join("\n");

  it("uses the repo's build script and dev server", () => {
    expect(numbered(lines)).toEqual([1, 2, 3, 4, 5]);
    expect(text).toContain(`pnpm install   (from ${WORKSPACE})`);
    expect(text).toContain(`pnpm build:plugins   (from ${WORKSPACE})`);
    expect(text).toContain("pnpm dev -- /path/to/repository");
  });

  it("stays off the CLI's build and pack", () => {
    expect(text).not.toContain("lore-plugin build");
    expect(text).not.toContain("lore-plugin dev");
    expect(text).not.toContain("lore-plugin pack");
  });
});
