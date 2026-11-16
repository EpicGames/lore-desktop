// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { createTargetDir, writeScaffold } from "../scaffold";

import type { ScaffoldFile } from "../scaffold";

const roots: string[] = [];

afterEach(() => {
  for (const dir of roots.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function tempRoot(): string {
  const dir = mkdtempSync(path.join(tmpdir(), "lore-scaffold-"));
  roots.push(dir);
  return dir;
}

// Mirrors the --out-dir layout, where neither the plugins root nor the @scope
// directory beneath it exists yet.
function scopedTarget(root: string): string {
  return path.join(root, "plugins", "@acme", "my-plugin");
}

function scopeParent(root: string): string {
  return path.join(root, "plugins", "@acme");
}

function plan(): ScaffoldFile[] {
  return [
    { relPath: "package.json", contents: '{ "name": "@acme/my-plugin" }\n' },
    { relPath: "tsconfig.json", contents: '{ "extends": "x" }\n' },
    { relPath: "README.md", contents: "# my-plugin\n" },
    { relPath: path.join("src", "contract.ts"), contents: "export {};\n" },
    { relPath: path.join("src", "main.ts"), contents: "export const m = 1;\n" },
  ];
}

// Returns the error so its errno code can be asserted; fails loudly when the
// call returns, so a silently-succeeding guard cannot pass as a caught throw.
function thrownBy(run: () => void): NodeJS.ErrnoException {
  try {
    run();
  } catch (error) {
    return error as NodeJS.ErrnoException;
  }

  throw new Error("expected the call to throw, but it returned");
}

describe("createTargetDir", () => {
  it("creates the absent @scope parent recursively", () => {
    const root = tempRoot();
    const target = scopedTarget(root);

    createTargetDir(target);

    expect(statSync(scopeParent(root)).isDirectory()).toBe(true);
    expect(statSync(target).isDirectory()).toBe(true);
  });

  // The leaf mkdir is non-recursive precisely so this fails: mkdir -p succeeds
  // on a directory that is already there, which would downgrade the refusal to
  // overwrite from a kernel guarantee to an advisory existsSync check.
  it("fails EEXIST on a target that already exists", () => {
    const target = scopedTarget(tempRoot());
    createTargetDir(target);

    expect(thrownBy(() => createTargetDir(target)).code).toBe("EEXIST");
  });

  it("fails EEXIST when the target path is an existing file", () => {
    const root = tempRoot();
    const target = scopedTarget(root);
    mkdirSync(scopeParent(root), { recursive: true });
    writeFileSync(target, "not a directory\n", "utf8");

    expect(thrownBy(() => createTargetDir(target)).code).toBe("EEXIST");
  });
});

describe("writeScaffold into a fresh target", () => {
  it("writes every planned file with its contents", () => {
    const target = scopedTarget(tempRoot());
    const files = plan();

    writeScaffold(target, files);

    expect(statSync(path.join(target, "src")).isDirectory()).toBe(true);
    for (const file of files) {
      expect(readFileSync(path.join(target, file.relPath), "utf8")).toBe(
        file.contents
      );
    }
  });

  it("creates the directory of a file planned under a new src/ subdirectory", () => {
    const target = scopedTarget(tempRoot());
    const page: ScaffoldFile = {
      relPath: path.join("src", "pages", "Page.tsx"),
      contents: "export {};\n",
    };

    writeScaffold(target, [...plan(), page]);

    expect(readFileSync(path.join(target, page.relPath), "utf8")).toBe(
      page.contents
    );
  });

  it("returns the planned relative paths sorted", () => {
    const target = scopedTarget(tempRoot());

    expect(writeScaffold(target, plan())).toEqual([
      "README.md",
      "package.json",
      path.join("src", "contract.ts"),
      path.join("src", "main.ts"),
      "tsconfig.json",
    ]);
  });
});

describe("writeScaffold refuses to overwrite", () => {
  // Called directly, with no prior existsSync check in the way, so this proves
  // the filesystem enforces the refusal rather than that the friendly check ran.
  it("fails EEXIST on an existing target and leaves its contents alone", () => {
    const root = tempRoot();
    const target = scopedTarget(root);
    mkdirSync(target, { recursive: true });
    const sentinel = path.join(target, "package.json");
    writeFileSync(sentinel, "existing plugin\n", "utf8");

    expect(thrownBy(() => writeScaffold(target, plan())).code).toBe("EEXIST");

    // The rollback must not fire here: the leaf mkdir threw before the try
    // block, so this directory was never proven to be ours to delete.
    expect(readFileSync(sentinel, "utf8")).toBe("existing plugin\n");
  });

  // The guaranteed-fresh target makes a pre-existing planned file reachable
  // only from within the plan itself, so the collision is built there. Without
  // "wx" the second write would truncate the first and the call would succeed.
  it("fails EEXIST rather than truncating a path the plan writes twice", () => {
    const target = scopedTarget(tempRoot());
    const files = [
      ...plan(),
      { relPath: "package.json", contents: "second write\n" },
    ];

    expect(thrownBy(() => writeScaffold(target, files)).code).toBe("EEXIST");
  });

  it("fails EEXIST when a planned path collides with the src directory", () => {
    const target = scopedTarget(tempRoot());
    const collision: ScaffoldFile = { relPath: "src", contents: "clobber\n" };

    expect(thrownBy(() => writeScaffold(target, [collision])).code).toBe(
      "EEXIST"
    );
  });
});

describe("writeScaffold rolls back a mid-write failure", () => {
  // A real kernel failure rather than a stubbed fs: a file's parent directory is
  // created non-recursively, so a relPath two absent levels deep fails ENOENT.
  // Placed mid-plan, so earlier files — one in a directory this run created
  // under src/ — have already landed when it fires.
  function failingPlan(): ScaffoldFile[] {
    const files = plan();
    return [
      ...files.slice(0, 2),
      {
        relPath: path.join("src", "pages", "Page.tsx"),
        contents: "export {};\n",
      },
      {
        relPath: path.join("absent", "deeper", "file.ts"),
        contents: "export {};\n",
      },
      ...files.slice(2),
    ];
  }

  it("removes the partial scaffold and propagates the error", () => {
    const target = scopedTarget(tempRoot());

    expect(thrownBy(() => writeScaffold(target, failingPlan())).code).toBe(
      "ENOENT"
    );
    expect(existsSync(target)).toBe(false);
    expect(existsSync(path.join(target, "package.json"))).toBe(false);
  });

  // Deliberate: the @scope parent came from the user's --out-dir, and the leaf
  // guard above is what protects an existing plugin, so keeping it is safe and
  // lets a corrected retry reuse it.
  it("leaves the @scope parent in place so a retry succeeds", () => {
    const root = tempRoot();
    const target = scopedTarget(root);

    thrownBy(() => writeScaffold(target, failingPlan()));

    expect(statSync(scopeParent(root)).isDirectory()).toBe(true);
    expect(existsSync(target)).toBe(false);

    expect(writeScaffold(target, plan())).toHaveLength(plan().length);
    expect(readFileSync(path.join(target, "README.md"), "utf8")).toBe(
      "# my-plugin\n"
    );
  });

  it("removes the partial scaffold when a wx collision fails the write", () => {
    const target = scopedTarget(tempRoot());
    const duplicate: ScaffoldFile = { relPath: "README.md", contents: "two\n" };

    thrownBy(() => writeScaffold(target, [...plan(), duplicate]));

    expect(existsSync(target)).toBe(false);
  });
});

describe("writeScaffold rollback spares content it did not create", () => {
  // Stands in for another local process writing under the target while the
  // write loop runs. The `contents` getter is the interleaving point —
  // writeScaffold reads it mid-loop, so the foreign file lands after this
  // invocation's own writes with no stub in front of node:fs. The same entry
  // then fails EEXIST on the src/ directory this run created, after its
  // contents were read.
  function intruderThenFailure(
    absPath: string,
    contents: string
  ): ScaffoldFile {
    return {
      relPath: "src",
      get contents(): string {
        writeFileSync(absPath, contents, "utf8");
        return "export {};\n";
      },
    };
  }

  it("keeps an unexpected file in the target, and the target with it", () => {
    const target = scopedTarget(tempRoot());
    const intruder = path.join(target, "CONCURRENT.txt");

    expect(
      thrownBy(() =>
        writeScaffold(target, [
          ...plan(),
          intruderThenFailure(intruder, "not ours\n"),
        ])
      ).code
    ).toBe("EEXIST");

    expect(readFileSync(intruder, "utf8")).toBe("not ours\n");
    expect(statSync(target).isDirectory()).toBe(true);
  });

  it("keeps an unexpected file under src/, and src/ with it", () => {
    const target = scopedTarget(tempRoot());
    const intruder = path.join(target, "src", "CONCURRENT.txt");

    // EEXIST rather than the ENOTEMPTY the rmdir attempts raise: a failure
    // inside the rollback must not displace the error the caller needs.
    expect(
      thrownBy(() =>
        writeScaffold(target, [
          ...plan(),
          intruderThenFailure(intruder, "not ours\n"),
        ])
      ).code
    ).toBe("EEXIST");

    expect(readFileSync(intruder, "utf8")).toBe("not ours\n");
    expect(statSync(path.join(target, "src")).isDirectory()).toBe(true);
    expect(statSync(target).isDirectory()).toBe(true);
  });

  it("still removes every file and directory it did create", () => {
    const target = scopedTarget(tempRoot());
    const intruder = path.join(target, "CONCURRENT.txt");

    thrownBy(() =>
      writeScaffold(target, [
        ...plan(),
        intruderThenFailure(intruder, "not ours\n"),
      ])
    );

    for (const file of plan()) {
      expect(existsSync(path.join(target, file.relPath))).toBe(false);
    }
    expect(existsSync(path.join(target, "src"))).toBe(false);
  });
});
