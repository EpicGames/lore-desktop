// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  expandHome,
  findWorkspaceRoot,
  isInsideRoot,
  resolveTarget,
  userPluginsDir,
  workspaceTsconfigBase,
} from "../target";

const FILESYSTEM_ROOT = path.parse(process.cwd()).root;

afterEach(() => {
  vi.restoreAllMocks();
});

// The host pins Electron's userData to {appData}/lore-desktop (see
// src/main/appIdentity.ts), so these are app.getPath("appData") per platform
// with lore-desktop/plugins beneath.
describe("userPluginsDir", () => {
  const home = path.join(path.sep, "home", "someone");

  it("uses Library/Application Support on macOS", () => {
    expect(userPluginsDir({ platform: "darwin", env: {}, home })).toBe(
      path.join(
        home,
        "Library",
        "Application Support",
        "lore-desktop",
        "plugins"
      )
    );
  });

  it("uses %APPDATA% on Windows", () => {
    expect(
      userPluginsDir({
        platform: "win32",
        env: {
          APPDATA: path.join("C:", "Users", "someone", "AppData", "Roaming"),
        },
        home,
      })
    ).toBe(
      path.join(
        "C:",
        "Users",
        "someone",
        "AppData",
        "Roaming",
        "lore-desktop",
        "plugins"
      )
    );
  });

  // Electron treats an empty variable as unset; `??` would have produced a
  // relative path.
  it.each([{}, { APPDATA: "" }])(
    "falls back to AppData/Roaming under home for env %o on Windows",
    (env) => {
      expect(userPluginsDir({ platform: "win32", env, home })).toBe(
        path.join(home, "AppData", "Roaming", "lore-desktop", "plugins")
      );
    }
  );

  it("uses $XDG_CONFIG_HOME on Linux", () => {
    expect(
      userPluginsDir({
        platform: "linux",
        env: { XDG_CONFIG_HOME: path.join(home, "xdg") },
        home,
      })
    ).toBe(path.join(home, "xdg", "lore-desktop", "plugins"));
  });

  it.each([{}, { XDG_CONFIG_HOME: "" }])(
    "falls back to ~/.config for env %o on Linux",
    (env) => {
      expect(userPluginsDir({ platform: "linux", env, home })).toBe(
        path.join(home, ".config", "lore-desktop", "plugins")
      );
    }
  );

  it("defaults to the running process's platform, env and home", () => {
    expect(userPluginsDir()).toBe(
      userPluginsDir({
        platform: process.platform,
        env: process.env,
        home: homedir(),
      })
    );
    expect(userPluginsDir()).not.toContain(".urc");
  });
});

describe("expandHome", () => {
  it("expands a bare ~ to the home directory", () => {
    expect(expandHome("~")).toBe(homedir());
  });

  it("expands a ~/ prefix and keeps the remainder", () => {
    expect(expandHome("~/sub")).toBe(path.join(homedir(), "sub"));
  });

  it("expands a ~ followed by the platform separator", () => {
    expect(expandHome(`~${path.sep}sub${path.sep}deep`)).toBe(
      path.join(homedir(), "sub", "deep")
    );
  });

  // The guard is "~/"-prefixed, not bare-"~": a directory literally named
  // "~foo" must survive untouched rather than becoming "$HOME/oo".
  it("passes ~foo through unchanged", () => {
    expect(expandHome("~foo")).toBe("~foo");
  });

  it("passes an ordinary relative path through unchanged", () => {
    expect(expandHome("some/dir")).toBe("some/dir");
  });
});

describe("resolveTarget", () => {
  it("writes to ./<name> when no --out-dir is given", () => {
    const cwd = path.join(FILESYSTEM_ROOT, "work", "here");
    vi.spyOn(process, "cwd").mockReturnValue(cwd);

    expect(resolveTarget(undefined, "acme", "my-plugin")).toEqual({
      parentRoot: cwd,
      targetDir: path.join(cwd, "my-plugin"),
    });
  });

  it("writes to <out-dir>/@<scope>/<name> for an absolute --out-dir", () => {
    const outDir = path.join(FILESYSTEM_ROOT, "plugins", "root");

    expect(resolveTarget(outDir, "acme", "my-plugin")).toEqual({
      parentRoot: outDir,
      targetDir: path.join(outDir, "@acme", "my-plugin"),
    });
  });

  it("resolves a relative --out-dir against the current directory", () => {
    const cwd = path.join(FILESYSTEM_ROOT, "work", "here");
    vi.spyOn(process, "cwd").mockReturnValue(cwd);

    expect(resolveTarget("../elsewhere", "acme", "my-plugin")).toEqual({
      parentRoot: path.join(FILESYSTEM_ROOT, "work", "elsewhere"),
      targetDir: path.join(
        FILESYSTEM_ROOT,
        "work",
        "elsewhere",
        "@acme",
        "my-plugin"
      ),
    });
  });

  it("expands a leading ~ in --out-dir", () => {
    expect(resolveTarget("~/plugins", "acme", "my-plugin")).toEqual({
      parentRoot: path.join(homedir(), "plugins"),
      targetDir: path.join(homedir(), "plugins", "@acme", "my-plugin"),
    });
  });
});

describe("isInsideRoot", () => {
  const root = path.join(FILESYSTEM_ROOT, "a", "root");

  it("accepts a direct child", () => {
    expect(isInsideRoot(root, path.join(root, "@acme", "my-plugin"))).toBe(
      true
    );
  });

  it("accepts a deeply nested descendant", () => {
    expect(isInsideRoot(root, path.join(root, "x", "y", "z"))).toBe(true);
  });

  // The appended separator is what rejects this: without it "/a/root-evil"
  // startsWith "/a/root".
  it("rejects a sibling that merely shares the root's prefix", () => {
    expect(isInsideRoot(root, `${root}-evil`)).toBe(false);
  });

  // Deliberately stricter than the host's isPathInside, which returns true
  // here: the scaffold must be a new directory beneath the root.
  it("rejects the root itself", () => {
    expect(isInsideRoot(root, root)).toBe(false);
  });

  it("rejects an ancestor of the root", () => {
    expect(isInsideRoot(root, path.join(FILESYSTEM_ROOT, "a"))).toBe(false);
  });

  // The separator is appended only when absent, so a filesystem root does not
  // become a "//" prefix that nothing matches.
  it("accepts a child of the filesystem root", () => {
    expect(isInsideRoot(FILESYSTEM_ROOT, path.join(FILESYSTEM_ROOT, "a"))).toBe(
      true
    );
  });

  it("treats a trailing separator on the root as equivalent to none", () => {
    const withSep = `${root}${path.sep}`;

    expect(isInsideRoot(withSep, path.join(root, "child"))).toBe(true);
    expect(isInsideRoot(withSep, `${root}-evil`)).toBe(false);
    expect(isInsideRoot(withSep, root)).toBe(false);
  });

  // The plugin-id pattern makes a traversing scope or name unrepresentable, so
  // these targets are built directly to exercise the backstop on its own.
  it.each([
    { label: "..", suffix: path.join("@acme", "..", "..", "outside") },
    { label: "a bare parent hop", suffix: path.join("..", "outside") },
    { label: "a traversal back to the root", suffix: ".." },
  ])("rejects a synthetic target traversing out via $label", ({ suffix }) => {
    expect(isInsideRoot(root, path.join(root, suffix))).toBe(false);
  });

  it("accepts a traversal that lands back inside the root", () => {
    expect(isInsideRoot(root, path.join(root, "a", "..", "b"))).toBe(true);
  });
});

// The predicate was split out of an exit-on-failure assertion without touching
// its logic. reference() is that original expression verbatim; the two must
// agree on every case, including the degenerate ones.
function reference(parentRoot: string, targetDir: string): boolean {
  const root = path.resolve(parentRoot);
  const target = path.resolve(targetDir);
  const prefix = root.endsWith(path.sep) ? root : `${root}${path.sep}`;

  return target.startsWith(prefix);
}

describe("isInsideRoot matches the pre-split expression", () => {
  const root = path.join(FILESYSTEM_ROOT, "a", "root");

  const fsRoot = FILESYSTEM_ROOT;
  const ancestor = path.join(fsRoot, "a");
  const rootWithSep = `${root}${path.sep}`;
  const escaping = path.join(root, "..", "out");
  const returning = path.join(root, "x", "..", "y");

  const CASES: readonly { label: string; root: string; target: string }[] = [
    { label: "direct child", root, target: path.join(root, "child") },
    { label: "nested descendant", root, target: path.join(root, "x", "y") },
    { label: "scoped child", root, target: path.join(root, "@acme", "p") },
    { label: "prefix-sharing sibling", root, target: `${root}-evil` },
    { label: "the root itself", root, target: root },
    {
      label: "trailing separator on the root",
      root: rootWithSep,
      target: root,
    },
    { label: "ancestor", root, target: ancestor },
    { label: "unrelated absolute", root, target: path.join(fsRoot, "b") },
    { label: "escaping traversal", root, target: escaping },
    { label: "returning traversal", root, target: returning },
    { label: "fs root to child", root: fsRoot, target: ancestor },
    { label: "fs root to itself", root: fsRoot, target: fsRoot },
    { label: "relative root", root: "rel", target: path.join("rel", "child") },
  ];

  it.each(CASES)("agrees on $label", (testCase) => {
    expect(isInsideRoot(testCase.root, testCase.target)).toBe(
      reference(testCase.root, testCase.target)
    );
  });

  // Documents the one case where the "reject target === root" rule does not
  // hold: a filesystem root already ends with the separator, so it is its own
  // prefix. Unreachable in the CLI, where targetDir always appends segments.
  it("returns true for the filesystem root compared with itself", () => {
    expect(isInsideRoot(FILESYSTEM_ROOT, FILESYSTEM_ROOT)).toBe(true);
  });
});

describe("findWorkspaceRoot", () => {
  const trees: string[] = [];

  afterEach(() => {
    for (const dir of trees.splice(0)) {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  function tree(): string {
    const dir = mkdtempSync(path.join(tmpdir(), "lore-target-"));
    trees.push(dir);
    return dir;
  }

  function deepSubdirectory(root: string): string {
    const deep = path.join(root, "packages", "plugins", "nested", "deep");
    mkdirSync(deep, { recursive: true });
    return deep;
  }

  function addWorkspaceManifest(root: string): void {
    const manifest = path.join(root, "pnpm-workspace.yaml");
    writeFileSync(manifest, "packages:\n", "utf8");
  }

  function addSdkManifest(root: string): void {
    const sdk = path.join(root, "packages", "plugin-sdk");
    mkdirSync(sdk, { recursive: true });
    writeFileSync(path.join(sdk, "package.json"), "{}\n", "utf8");
  }

  it("finds the root from a deep subdirectory when both markers exist", () => {
    const root = tree();
    addWorkspaceManifest(root);
    addSdkManifest(root);

    expect(findWorkspaceRoot(deepSubdirectory(root))).toBe(root);
  });

  it("finds the root when started at the root itself", () => {
    const root = tree();
    addWorkspaceManifest(root);
    addSdkManifest(root);

    expect(findWorkspaceRoot(root)).toBe(root);
  });

  // An unrelated monorepo also has a pnpm-workspace.yaml, and it cannot resolve
  // the `workspace:^` protocol the found branch emits.
  it("does not match a pnpm workspace that does not contain the SDK", () => {
    const root = tree();
    addWorkspaceManifest(root);

    expect(findWorkspaceRoot(deepSubdirectory(root))).toBeUndefined();
  });

  it("does not match a tree holding the SDK but no pnpm workspace", () => {
    const root = tree();
    addSdkManifest(root);

    expect(findWorkspaceRoot(deepSubdirectory(root))).toBeUndefined();
  });

  it("returns undefined when neither marker exists", () => {
    const root = tree();

    expect(findWorkspaceRoot(deepSubdirectory(root))).toBeUndefined();
  });

  it("terminates at the filesystem root rather than looping", () => {
    expect(findWorkspaceRoot(FILESYSTEM_ROOT)).toBeUndefined();
  });
});

describe("workspaceTsconfigBase", () => {
  const root = path.join(FILESYSTEM_ROOT, "repo");

  it("points a packages/plugins/@scope/name plugin two levels up", () => {
    const target = path.join(root, "packages", "plugins", "@acme", "tool");

    expect(workspaceTsconfigBase(target, root)).toBe(
      "../../tsconfig.base.json"
    );
  });

  // create without --out-dir scaffolds into the current directory, which can
  // be anywhere in the repository.
  it("reaches the base from a plugin elsewhere in the repository", () => {
    const target = path.join(root, "tools", "tool");

    expect(workspaceTsconfigBase(target, root)).toBe(
      "../../packages/plugins/tsconfig.base.json"
    );
  });
});
