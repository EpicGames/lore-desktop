// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  mkdtempSync,
  mkdirSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "fs";
import os from "os";
import path from "path";

import {
  clearRealpathRootCache,
  isPathInside,
  isRealPathInside,
  resolveInsideDirectory,
} from "../resolveInsideDirectory";

// Lexical-layer behavior. Uses a non-existent root with lexicalOnly so no
// realpath syscall runs (the realpath layer is exercised separately below).
describe("resolveInsideDirectory (lexical)", () => {
  const root = "/repo";
  const lex = { lexicalOnly: true } as const;

  it("resolves path with leading slash", async () => {
    expect(await resolveInsideDirectory(root, "/README.md", lex)).toBe(
      path.resolve(root, "README.md")
    );
  });

  it("resolves path without leading slash", async () => {
    expect(await resolveInsideDirectory(root, "README.md", lex)).toBe(
      path.resolve(root, "README.md")
    );
  });

  it("resolves nested path without leading slash", async () => {
    expect(await resolveInsideDirectory(root, "src/index.ts", lex)).toBe(
      path.resolve(root, "src/index.ts")
    );
  });

  it("throws on path traversal", async () => {
    await expect(
      resolveInsideDirectory(root, "/../etc/passwd", lex)
    ).rejects.toThrow("Path escapes directory");
  });

  it("throws on path traversal without leading slash", async () => {
    await expect(
      resolveInsideDirectory(root, "../etc/passwd", lex)
    ).rejects.toThrow("Path escapes directory");
  });

  it("resolves root path", async () => {
    expect(await resolveInsideDirectory(root, "/", lex)).toBe(
      path.resolve(root)
    );
  });

  it("rejects a non-string path", async () => {
    await expect(
      // @ts-expect-error testing untrusted-renderer input
      resolveInsideDirectory(root, { toString: () => "/etc/passwd" }, lex)
    ).rejects.toThrow("Path is not a string");
  });

  it("rejects a path containing a null byte", async () => {
    await expect(
      resolveInsideDirectory(root, "README\0.md", lex)
    ).rejects.toThrow("null byte");
  });
});

// Realpath/symlink-escape layer (the default). Exercises real on-disk symlinks.
describe("resolveInsideDirectory (realpath)", () => {
  let root: string;
  let outside: string;

  beforeEach(() => {
    // realpathSync.native to collapse macOS's /var -> /private/var symlink AND
    // restore on-disk casing up front, matching how the resolver canonicalizes.
    root = realpathSync.native(mkdtempSync(path.join(os.tmpdir(), "ridt-")));
    outside = realpathSync.native(
      mkdtempSync(path.join(os.tmpdir(), "ridt-out-"))
    );
    mkdirSync(path.join(root, "src"));
    writeFileSync(path.join(root, "src", "index.ts"), "x");
    writeFileSync(path.join(outside, "secret.txt"), "s");
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
    rmSync(outside, { recursive: true, force: true });
    // Each test uses a fresh tmp root; drop cached realpaths between them.
    clearRealpathRootCache();
  });

  it("resolves a normal in-repo file", async () => {
    expect(await resolveInsideDirectory(root, "src/index.ts")).toBe(
      path.join(root, "src", "index.ts")
    );
  });

  it("throws when a symlink points outside the repo", async () => {
    symlinkSync(outside, path.join(root, "escape"));
    // "escape/secret.txt" is lexically inside root but realpaths outside.
    await expect(
      resolveInsideDirectory(root, "escape/secret.txt")
    ).rejects.toThrow("Path escapes directory");
  });

  it("throws when a symlinked directory points outside the repo", async () => {
    symlinkSync(outside, path.join(root, "link"));
    await expect(resolveInsideDirectory(root, "link")).rejects.toThrow(
      "Path escapes directory"
    );
  });

  it("allows an in-repo symlink and returns the lexical (link) path", async () => {
    symlinkSync(path.join(root, "src"), path.join(root, "src-link"));
    // The realpath check passes (resolves to root/src), but we return the
    // lexical path so callers operate on the link, not its target.
    expect(await resolveInsideDirectory(root, "src-link/index.ts")).toBe(
      path.join(root, "src-link", "index.ts")
    );
  });

  it("throws for a missing file by default", async () => {
    await expect(
      resolveInsideDirectory(root, "does/not/exist.ts")
    ).rejects.toThrow();
  });

  it("allows a missing in-repo file when allowMissing is set", async () => {
    expect(
      await resolveInsideDirectory(root, "src/new-file.ts", {
        allowMissing: true,
      })
    ).toBe(path.join(root, "src", "new-file.ts"));
  });

  it("blocks a write through a symlinked ancestor even when the leaf is missing", async () => {
    symlinkSync(outside, path.join(root, "linkdir"));
    // linkdir resolves outside; the not-yet-created leaf must not let it slip through.
    await expect(
      resolveInsideDirectory(root, "linkdir/new-file.ts", {
        allowMissing: true,
      })
    ).rejects.toThrow("Path escapes directory");
  });

  it("allows a missing leaf under an existing file path (ENOTDIR ancestor walk)", async () => {
    // The leaf's parent is a regular file: realpath of the leaf throws ENOTDIR,
    // not ENOENT. The ancestor walk must climb past it to the real directory
    // and still resolve as in-repo rather than rethrowing the raw errno.
    expect(
      await resolveInsideDirectory(root, "src/index.ts/child.ts", {
        allowMissing: true,
      })
    ).toBe(path.join(root, "src", "index.ts", "child.ts"));
  });

  it("rethrows ELOOP from a symlink loop instead of treating it as missing", async () => {
    symlinkSync(path.join(root, "b"), path.join(root, "a"));
    symlinkSync(path.join(root, "a"), path.join(root, "b"));
    // A loop is not "missing" — allowMissing only recovers ENOENT/ENOTDIR, so
    // the caller (which wraps reads in try/catch) sees the real error.
    await expect(
      resolveInsideDirectory(root, "a", { allowMissing: true })
    ).rejects.toThrow(expect.objectContaining({ code: "ELOOP" }));
  });

  it("skips the realpath check under lexicalOnly", async () => {
    symlinkSync(outside, path.join(root, "escape"));
    // Lexically inside root; lexicalOnly returns it without following the link.
    expect(
      await resolveInsideDirectory(root, "escape/secret.txt", {
        lexicalOnly: true,
      })
    ).toBe(path.join(root, "escape", "secret.txt"));
  });
});

describe("isPathInside", () => {
  it("treats the root itself as inside", () => {
    expect(isPathInside("/repo", "/repo")).toBe(true);
  });

  it("treats a child as inside", () => {
    expect(isPathInside("/repo", "/repo/src/index.ts")).toBe(true);
  });

  it("rejects a sibling with a shared prefix", () => {
    expect(isPathInside("/repo", "/repo-evil/x")).toBe(false);
  });

  it("does not synthesize a double separator when root is the filesystem root", () => {
    // root === path.sep already ends in a separator; "/etc" must count as
    // inside "/" rather than being rejected by a "//" boundary.
    expect(isPathInside(path.sep, path.join(path.sep, "etc"))).toBe(true);
  });
});

describe("isRealPathInside", () => {
  let root: string;
  let outside: string;

  beforeEach(() => {
    // Not realpath'd: the helper must resolve both sides itself, or macOS's
    // /var -> /private/var would read as an escape.
    root = mkdtempSync(path.join(os.tmpdir(), "irpi-"));
    outside = realpathSync.native(
      mkdtempSync(path.join(os.tmpdir(), "irpi-out-"))
    );
    mkdirSync(path.join(root, "src"));
    writeFileSync(path.join(root, "src", "index.ts"), "x");
    writeFileSync(path.join(outside, "secret.txt"), "s");
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
    rmSync(outside, { recursive: true, force: true });
  });

  it("accepts a real file under an unresolved root", () => {
    expect(isRealPathInside(root, path.join(root, "src", "index.ts"))).toBe(
      true
    );
  });

  it("accepts a file reached through a symlink that stays inside", () => {
    symlinkSync(path.join(root, "src"), path.join(root, "src-link"));
    expect(
      isRealPathInside(root, path.join(root, "src-link", "index.ts"))
    ).toBe(true);
  });

  it("rejects a file reached through a symlinked directory pointing out", () => {
    symlinkSync(outside, path.join(root, "escape"));
    expect(
      isRealPathInside(root, path.join(root, "escape", "secret.txt"))
    ).toBe(false);
  });

  it("rejects a symlinked file pointing out", () => {
    symlinkSync(path.join(outside, "secret.txt"), path.join(root, "leaf"));
    expect(isRealPathInside(root, path.join(root, "leaf"))).toBe(false);
  });

  it("fails closed when the target cannot be resolved", () => {
    // Nothing on disk to judge, so containment is unproven, not granted.
    expect(isRealPathInside(root, path.join(root, "missing.ts"))).toBe(false);
  });

  it("fails closed when the root cannot be resolved", () => {
    expect(
      isRealPathInside(path.join(root, "gone"), path.join(root, "src"))
    ).toBe(false);
  });
});
