// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { execFileSync } from "child_process";
import { randomBytes } from "crypto";
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpath,
  realpathSync,
  mkdirSync,
  rmSync,
  renameSync,
  symlinkSync,
  writeFileSync,
} from "fs";
import { access, lstat, open, readdir, stat } from "fs/promises";
import fs from "node:fs";
import { tmpdir } from "os";
import { basename, dirname, join } from "path";
import { Writable } from "stream";

import { dialog } from "electron";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import yauzl from "yauzl";

import { downloadAsset } from "./downloadAsset";

import type * as FsModuleNs from "fs";
import type * as FsPromisesModuleNs from "fs/promises";

vi.mock("electron", () => ({
  dialog: { showOpenDialog: vi.fn() },
}));

vi.mock("fs", async (importOriginal) => {
  const actual = await importOriginal<typeof FsModuleNs>();
  const realpathMock = vi.fn(actual.realpath) as typeof actual.realpath & {
    native: typeof actual.realpath.native;
  };
  realpathMock.native = vi.fn(actual.realpath.native);
  return {
    ...actual,
    realpath: realpathMock,
  };
});

vi.mock("fs/promises", async (importOriginal) => {
  const actual = await importOriginal<typeof FsPromisesModuleNs>();
  return {
    ...actual,
    readdir: vi.fn(actual.readdir),
    open: vi.fn(actual.open),
    access: vi.fn(actual.access),
    lstat: vi.fn(actual.lstat),
    stat: vi.fn(actual.stat),
  };
});

function fakeDirent(
  name: string,
  kind: "file" | "directory"
): FsModuleNs.Dirent {
  return {
    name,
    isFile: () => kind === "file",
    isDirectory: () => kind === "directory",
    isSymbolicLink: () => false,
  } as unknown as FsModuleNs.Dirent;
}

function readZip(zipPath: string): Promise<Record<string, string | null>> {
  return new Promise((resolve, reject) => {
    yauzl.open(zipPath, { lazyEntries: true }, (openErr, zip) => {
      if (openErr) return reject(openErr);
      const entries: Record<string, string | null> = Object.create(null);
      zip.on("error", reject);
      zip.on("end", () => resolve(entries));
      zip.on("entry", (entry: yauzl.Entry) => {
        if (entry.fileName.endsWith("/")) {
          entries[entry.fileName] = null;
          return zip.readEntry();
        }
        zip.openReadStream(entry, (streamErr, stream) => {
          if (streamErr) return reject(streamErr);
          const chunks: Buffer[] = [];
          stream.on("data", (c: Buffer) => chunks.push(c));
          stream.on("error", reject);
          stream.on("end", () => {
            entries[entry.fileName] = Buffer.concat(chunks).toString("utf8");
            zip.readEntry();
          });
        });
      });
      zip.readEntry();
    });
  });
}

function failWritesAfter(limit: number) {
  const actualCreateWriteStream = fs.createWriteStream.bind(fs);
  return vi.spyOn(fs, "createWriteStream").mockImplementation(((
    outPath: fs.PathLike,
    opts?: unknown
  ) => {
    const real = actualCreateWriteStream(outPath, opts as never);
    let writtenBytes = 0;
    const failing = new Writable({
      write(chunk, _enc, cb) {
        writtenBytes += (chunk as Buffer).length;
        if (writtenBytes > limit) {
          const err = Object.assign(new Error("no space left on device"), {
            code: "ENOSPC",
          });
          real.destroy();
          cb(err);
          return;
        }
        real.write(chunk, cb);
      },
      final(cb) {
        real.end(cb);
      },
      destroy(err, cb) {
        real.destroy();
        cb(err);
      },
    });
    real.once("open", (fd) => failing.emit("open", fd));
    return failing as unknown as fs.WriteStream;
  }) as never);
}

function chooseDestination(destination = dest) {
  vi.mocked(dialog.showOpenDialog).mockResolvedValue({
    canceled: false,
    filePaths: [destination],
  } as never);
}

function selectDestination(): string {
  const destination = mkdtempSync(join(tmpdir(), "dl-dest-"));
  chooseDestination(destination);
  extraDirs.push(destination);
  return destination;
}

const extraDirs: string[] = [];

let repo: string;
let outside: string;
let dest: string;

beforeAll(() => {
  repo = mkdtempSync(join(tmpdir(), "dl-repo-"));
  outside = mkdtempSync(join(tmpdir(), "dl-outside-"));
  dest = mkdtempSync(join(tmpdir(), "dl-dest-"));
  writeFileSync(join(outside, "secret.txt"), "secret");
  writeFileSync(join(repo, "ok.txt"), "ok");
  symlinkSync(outside, join(repo, "swapped"), "dir");
  symlinkSync(join(outside, "secret.txt"), join(repo, "swapped-file"), "file");
});

afterAll(() => {
  for (const d of [repo, outside, dest, ...extraDirs]) {
    rmSync(d, { recursive: true, force: true });
  }
});

describe("downloadAsset", () => {
  it("does not export content behind entries swapped for symlinks after listing", async () => {
    chooseDestination();
    vi.mocked(readdir).mockImplementationOnce((async () => [
      fakeDirent("ok.txt", "file"),
      fakeDirent("swapped", "directory"),
      fakeDirent("swapped-file", "file"),
    ]) as never);

    await downloadAsset(repo, repo);

    const entries = await readZip(join(dest, `${basename(repo)}.zip`));
    expect(entries).toEqual({ "ok.txt": "ok" });
  });

  it("exports nested directories with their contents", async () => {
    const container = mkdtempSync(join(tmpdir(), "dl-container-"));
    const selected = join(container, "tree");
    mkdirSync(join(selected, "a", "b"), { recursive: true });
    writeFileSync(join(selected, "top.txt"), "top");
    writeFileSync(join(selected, "a", "b", "deep.txt"), "deep");
    const destination = selectDestination();

    await downloadAsset(selected, container);

    const entries = await readZip(join(destination, "tree.zip"));
    expect(entries).toEqual({
      "top.txt": "top",
      "a/": null,
      "a/b/": null,
      "a/b/deep.txt": "deep",
    });
    rmSync(container, { recursive: true, force: true });
  });

  it("rejects a selected directory swapped for an outside symlink while the dialog is open", async () => {
    const container = mkdtempSync(join(tmpdir(), "dl-container-"));
    const selected = join(container, "sub");
    mkdirSync(selected);
    writeFileSync(join(selected, "ok.txt"), "ok");
    vi.mocked(dialog.showOpenDialog).mockImplementation((async () => {
      renameSync(selected, join(container, "moved-away"));
      symlinkSync(outside, selected, "dir");
      return { canceled: false, filePaths: [dest] };
    }) as never);

    await expect(downloadAsset(selected, container)).rejects.toThrow(
      "outside the repository"
    );
    expect(existsSync(join(dest, "sub.zip"))).toBe(false);
    rmSync(container, { recursive: true, force: true });
  });

  it("rejects a selected directory swapped for a symlink to .lore while the dialog is open", async () => {
    const container = mkdtempSync(join(tmpdir(), "dl-container-"));
    mkdirSync(join(container, ".lore"));
    writeFileSync(join(container, ".lore", "meta.txt"), "metadata");
    const selected = join(container, "sub");
    mkdirSync(selected);
    vi.mocked(dialog.showOpenDialog).mockImplementation((async () => {
      renameSync(selected, join(container, "moved-away"));
      symlinkSync(join(container, ".lore"), selected, "dir");
      return { canceled: false, filePaths: [dest] };
    }) as never);

    await expect(downloadAsset(selected, container)).rejects.toThrow();
    expect(existsSync(join(dest, "sub.zip"))).toBe(false);
    rmSync(container, { recursive: true, force: true });
  });

  it("skips a recursion entry that points into .lore", async () => {
    const container = mkdtempSync(join(tmpdir(), "dl-container-"));
    mkdirSync(join(container, ".lore"));
    writeFileSync(join(container, ".lore", "meta.txt"), "metadata-secret");
    const selected = join(container, "sub");
    mkdirSync(selected);
    writeFileSync(join(selected, "ok.txt"), "ok");
    symlinkSync(join(container, ".lore"), join(selected, "linked"), "dir");
    symlinkSync(
      join(container, ".lore", "meta.txt"),
      join(selected, "linked-file"),
      "file"
    );
    chooseDestination();
    vi.mocked(readdir).mockImplementationOnce((async () => [
      fakeDirent("ok.txt", "file"),
      fakeDirent("linked", "directory"),
      fakeDirent("linked-file", "file"),
    ]) as never);

    await downloadAsset(selected, container);

    const entries = await readZip(join(dest, "sub.zip"));
    expect(entries).toEqual({ "ok.txt": "ok" });
    rmSync(container, { recursive: true, force: true });
  });

  it("rejects a single file swapped for a symlink before it is opened", async () => {
    const container = mkdtempSync(join(tmpdir(), "dl-container-"));
    const file = join(container, "single.txt");
    writeFileSync(file, "single");
    const actualOpen = (
      await vi.importActual<typeof FsPromisesModuleNs>("fs/promises")
    ).open;
    chooseDestination();
    vi.mocked(open).mockImplementation((async (p: string, ...rest: never[]) => {
      if (p === file) {
        rmSync(file);
        symlinkSync(join(outside, "secret.txt"), file, "file");
      }
      return (actualOpen as (...a: unknown[]) => unknown)(p, ...rest);
    }) as never);

    await expect(downloadAsset(file, container)).rejects.toThrow();
    vi.mocked(open).mockImplementation(actualOpen as never);
    expect(existsSync(join(dest, "single.txt"))).toBe(false);
    rmSync(container, { recursive: true, force: true });
  });

  it("rejects a selected directory swapped for an in-repository symlink after lstat", async () => {
    const container = mkdtempSync(join(tmpdir(), "dl-container-"));
    const selected = join(container, "sub");
    const sibling = join(container, "sibling");
    mkdirSync(selected);
    mkdirSync(sibling);
    writeFileSync(join(selected, "ok.txt"), "ok");
    writeFileSync(join(sibling, "sibling-content.txt"), "sibling");
    const actualAccess = (
      await vi.importActual<typeof FsPromisesModuleNs>("fs/promises")
    ).access;
    const destination = selectDestination();
    vi.mocked(access).mockImplementation((async (
      p: string,
      ...rest: never[]
    ) => {
      if (
        p === join(destination, "sub.zip") &&
        !existsSync(join(container, "moved"))
      ) {
        renameSync(selected, join(container, "moved"));
        symlinkSync(sibling, selected, "dir");
      }
      return (actualAccess as (...a: unknown[]) => unknown)(p, ...rest);
    }) as never);

    await expect(downloadAsset(selected, container)).rejects.toThrow(
      "changed during export"
    );
    vi.mocked(access).mockImplementation(actualAccess as never);
    expect(existsSync(join(container, "moved"))).toBe(true);
    expect(readdirSync(destination)).toEqual([]);
    rmSync(container, { recursive: true, force: true });
  });

  it("rejects a selected directory replaced by a sibling directory while probing the destination name", async () => {
    const container = mkdtempSync(join(tmpdir(), "dl-container-"));
    const selected = join(container, "sub");
    const sibling = join(container, "sibling");
    mkdirSync(selected);
    mkdirSync(sibling);
    writeFileSync(join(selected, "ok.txt"), "ok");
    writeFileSync(join(sibling, "sibling-content.txt"), "sibling");
    const actualAccess = (
      await vi.importActual<typeof FsPromisesModuleNs>("fs/promises")
    ).access;
    const destination = selectDestination();
    vi.mocked(access).mockImplementation((async (
      p: string,
      ...rest: never[]
    ) => {
      if (
        p === join(destination, "sub.zip") &&
        !existsSync(join(container, "moved"))
      ) {
        renameSync(selected, join(container, "moved"));
        renameSync(sibling, selected);
      }
      return (actualAccess as (...a: unknown[]) => unknown)(p, ...rest);
    }) as never);

    await expect(downloadAsset(selected, container)).rejects.toThrow(
      "changed during export"
    );
    vi.mocked(access).mockImplementation(actualAccess as never);
    expect(readdirSync(destination)).toEqual([]);
    rmSync(container, { recursive: true, force: true });
  });

  it("exports files and folders when the volume reports zero inodes", async () => {
    const container = realpathSync(
      mkdtempSync(join(tmpdir(), "dl-container-"))
    );
    const selected = join(container, "zero-dir");
    mkdirSync(join(selected, "nested"), { recursive: true });
    writeFileSync(join(selected, "nested", "zero.txt"), "zero-content");
    const destination = selectDestination();
    const actual =
      await vi.importActual<typeof FsPromisesModuleNs>("fs/promises");
    const zeroIno = (st: object) =>
      Object.assign(Object.create(st), { ino: 0n });

    vi.mocked(lstat).mockImplementation((async (p: string, opts?: unknown) => {
      const st = await (actual.lstat as (...a: unknown[]) => Promise<object>)(
        p,
        opts
      );
      return p.startsWith(container) ? zeroIno(st) : st;
    }) as never);
    vi.mocked(stat).mockImplementation((async (p: string, opts?: unknown) => {
      const st = await (actual.stat as (...a: unknown[]) => Promise<object>)(
        p,
        opts
      );
      return p.startsWith(container) ? zeroIno(st) : st;
    }) as never);
    vi.mocked(open).mockImplementation((async (p: string, ...rest: never[]) => {
      const handle = await (actual.open as (...a: unknown[]) => Promise<never>)(
        p,
        ...rest
      );
      if (!p.startsWith(container)) return handle;
      return new Proxy(handle as object, {
        get(target, key) {
          if (key === "stat") {
            return async (opts: unknown) =>
              zeroIno(
                await (
                  target as { stat: (o: unknown) => Promise<object> }
                ).stat(opts)
              );
          }
          const value = (target as Record<PropertyKey, unknown>)[key];
          return typeof value === "function" ? value.bind(target) : value;
        },
      });
    }) as never);

    try {
      await downloadAsset(selected, container);
      await downloadAsset(join(selected, "nested", "zero.txt"), container);
    } finally {
      vi.mocked(lstat).mockImplementation(actual.lstat as never);
      vi.mocked(stat).mockImplementation(actual.stat as never);
      vi.mocked(open).mockImplementation(actual.open as never);
    }

    const entries = await readZip(join(destination, "zero-dir.zip"));
    expect(entries).toEqual({
      "nested/": null,
      "nested/zero.txt": "zero-content",
    });
    expect(readFileSync(join(destination, "zero.txt"), "utf8")).toBe(
      "zero-content"
    );
    rmSync(container, { recursive: true, force: true });
  });

  it("includes folders and files whose names start with double dots", async () => {
    const container = mkdtempSync(join(tmpdir(), "dl-container-"));
    const selected = join(container, "tree");
    mkdirSync(join(selected, "..backup"), { recursive: true });
    writeFileSync(join(selected, "..backup", "..note.txt"), "dotdot");
    const destination = selectDestination();

    await downloadAsset(selected, container);

    const entries = await readZip(join(destination, "tree.zip"));
    expect(entries).toEqual({
      "..backup/": null,
      "..backup/..note.txt": "dotdot",
    });
    rmSync(container, { recursive: true, force: true });
  });

  it("exports via portable realpath fallback when native realpath fails on a virtual mount", async () => {
    const container = mkdtempSync(join(tmpdir(), "dl-container-"));
    const selected = join(container, "vfs");
    mkdirSync(selected);
    writeFileSync(join(selected, "data.txt"), "vfs-data");
    const destination = selectDestination();
    const actualFs = await vi.importActual<typeof FsModuleNs>("fs");
    vi.mocked(realpath.native).mockImplementation(((
      _p: fs.PathLike,
      cb: (err: NodeJS.ErrnoException | null, resolvedPath?: string) => void
    ) => {
      cb(Object.assign(new Error("ENOENT"), { code: "ENOENT" }));
    }) as never);
    vi.mocked(realpath).mockClear();

    try {
      await downloadAsset(selected, container);
    } finally {
      vi.mocked(realpath.native).mockImplementation(actualFs.realpath.native);
    }

    expect(vi.mocked(realpath)).toHaveBeenCalled();
    const entries = await readZip(join(destination, "vfs.zip"));
    expect(entries).toEqual({ "data.txt": "vfs-data" });
    rmSync(container, { recursive: true, force: true });
  });

  it("exports when native realpath gives the repository a different spelling and only the children fall back", async () => {
    const container = mkdtempSync(join(tmpdir(), "dl-container-"));
    const selected = join(container, "vfs");
    mkdirSync(join(selected, "nested"), { recursive: true });
    writeFileSync(join(selected, "data.txt"), "vfs-data");
    writeFileSync(join(selected, "nested", "deep.txt"), "deep");
    const destination = selectDestination();
    const actualFs = await vi.importActual<typeof FsModuleNs>("fs");
    vi.mocked(realpath.native).mockImplementation(((
      p: fs.PathLike,
      cb: (err: NodeJS.ErrnoException | null, resolvedPath?: string) => void
    ) => {
      if (p === container) {
        cb(null, `${container}-long-form`);
        return;
      }
      cb(Object.assign(new Error("ENOENT"), { code: "ENOENT" }));
    }) as never);

    try {
      await downloadAsset(selected, container);
    } finally {
      vi.mocked(realpath.native).mockImplementation(actualFs.realpath.native);
    }

    const entries = await readZip(join(destination, "vfs.zip"));
    expect(entries).toEqual({
      "data.txt": "vfs-data",
      "nested/": null,
      "nested/deep.txt": "deep",
    });
    rmSync(container, { recursive: true, force: true });
  });

  it("rejects promptly and cleans up the partial zip when writing the zip fails", async () => {
    const container = mkdtempSync(join(tmpdir(), "dl-container-"));
    const selected = join(container, "big");
    mkdirSync(selected);
    writeFileSync(join(selected, "payload.bin"), randomBytes(4 * 1024 * 1024));
    const destination = selectDestination();
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => {
      unhandled.push(reason);
    };
    process.on("unhandledRejection", onUnhandled);

    const createWriteStreamSpy = failWritesAfter(512 * 1024);

    try {
      await expect(downloadAsset(selected, container)).rejects.toThrow(
        "no space left on device"
      );
      await new Promise((r) => setImmediate(r));
    } finally {
      createWriteStreamSpy.mockRestore();
      process.off("unhandledRejection", onUnhandled);
    }

    expect(unhandled).toEqual([]);
    expect(readdirSync(destination)).toEqual([]);
    rmSync(container, { recursive: true, force: true });
  });

  it("removes the partial file when copying a single file fails", async () => {
    const container = mkdtempSync(join(tmpdir(), "dl-container-"));
    const file = join(container, "big.bin");
    writeFileSync(file, randomBytes(4 * 1024 * 1024));
    const destination = selectDestination();
    const createWriteStreamSpy = failWritesAfter(512 * 1024);

    try {
      await expect(downloadAsset(file, container)).rejects.toThrow(
        "no space left on device"
      );
    } finally {
      createWriteStreamSpy.mockRestore();
    }

    expect(readdirSync(destination)).toEqual([]);
    rmSync(container, { recursive: true, force: true });
  });

  async function failOpenWithBusy(target: string) {
    const actualOpen = (
      await vi.importActual<typeof FsPromisesModuleNs>("fs/promises")
    ).open;
    vi.mocked(open).mockImplementation((async (p: string, ...rest: never[]) => {
      if (p === target) {
        throw Object.assign(new Error("EBUSY: resource busy or locked"), {
          code: "EBUSY",
        });
      }
      return (actualOpen as (...a: unknown[]) => unknown)(p, ...rest);
    }) as never);
    return () => vi.mocked(open).mockImplementation(actualOpen as never);
  }

  it("rejects a folder export with the open error when a file is locked", async () => {
    const container = mkdtempSync(join(tmpdir(), "dl-container-"));
    const selected = join(container, "locked");
    mkdirSync(selected);
    writeFileSync(join(selected, "a.txt"), "a");
    writeFileSync(join(selected, "b.txt"), "b");
    const destination = selectDestination();
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => {
      unhandled.push(reason);
    };
    process.on("unhandledRejection", onUnhandled);
    const restoreOpen = await failOpenWithBusy(join(selected, "b.txt"));

    try {
      await expect(downloadAsset(selected, container)).rejects.toThrow("EBUSY");
      await new Promise((r) => setImmediate(r));
    } finally {
      restoreOpen();
      process.off("unhandledRejection", onUnhandled);
    }

    expect(unhandled).toEqual([]);
    expect(readdirSync(destination)).toEqual([]);
    rmSync(container, { recursive: true, force: true });
  });

  it("rejects a single file export with the open error when the file is locked", async () => {
    const container = mkdtempSync(join(tmpdir(), "dl-container-"));
    const file = join(container, "locked.txt");
    writeFileSync(file, "locked");
    const destination = selectDestination();
    const restoreOpen = await failOpenWithBusy(file);

    try {
      await expect(downloadAsset(file, container)).rejects.toThrow("EBUSY");
    } finally {
      restoreOpen();
    }

    expect(readdirSync(destination)).toEqual([]);
    rmSync(container, { recursive: true, force: true });
  });

  it.skipIf(process.platform === "win32")(
    "rejects a selected FIFO without blocking",
    { timeout: 2000 },
    async (ctx) => {
      const container = mkdtempSync(join(tmpdir(), "dl-container-"));
      const fifo = join(container, "pipe");
      try {
        execFileSync("mkfifo", [fifo]);
      } catch {
        ctx.skip();
      }
      const destination = selectDestination();

      await expect(downloadAsset(fifo, container)).rejects.toThrow(
        "Selected file changed during export"
      );

      expect(readdirSync(destination)).toEqual([]);
      rmSync(container, { recursive: true, force: true });
    }
  );

  it("copies a regular single file", async () => {
    const container = mkdtempSync(join(tmpdir(), "dl-container-"));
    writeFileSync(join(container, "plain.txt"), "plain-content");
    chooseDestination();

    await downloadAsset(join(container, "plain.txt"), container);

    expect(readFileSync(join(dest, "plain.txt"), "utf8")).toBe("plain-content");
    rmSync(container, { recursive: true, force: true });
  });

  describe("swap between recheck and use", () => {
    let repo2: string;

    beforeEach(() => {
      repo2 = mkdtempSync(join(tmpdir(), "dl-repo2-"));
      writeFileSync(join(repo2, "ok.txt"), "ok");
      writeFileSync(join(repo2, "victim.txt"), "victim-content");
      mkdirSync(join(repo2, "victimdir"));
      writeFileSync(join(repo2, "victimdir", "inner.txt"), "inner");
      chooseDestination();
    });

    const zipEntries = () => readZip(join(dest, `${basename(repo2)}.zip`));

    it("skips a file replaced by a symlink before it is opened", async () => {
      const target = join(repo2, "victim.txt");
      const actualOpen = (
        await vi.importActual<typeof FsPromisesModuleNs>("fs/promises")
      ).open;
      vi.mocked(open).mockImplementation((async (
        p: string,
        ...rest: never[]
      ) => {
        if (p === target) {
          rmSync(target);
          symlinkSync(join(outside, "secret.txt"), target, "file");
        }
        return (actualOpen as (...a: unknown[]) => unknown)(p, ...rest);
      }) as never);

      await downloadAsset(repo2, repo2);
      vi.mocked(open).mockImplementation(actualOpen as never);

      expect(await zipEntries()).toEqual({
        "ok.txt": "ok",
        "victimdir/": null,
        "victimdir/inner.txt": "inner",
      });
    });

    it("stops a directory swapped while its files are opened ahead and closes every opened file", async () => {
      const many = join(repo2, "many");
      const sibling = join(repo2, "many-sibling");
      mkdirSync(many);
      mkdirSync(sibling);
      for (let i = 0; i < 40; i++) {
        writeFileSync(join(many, `f${i}.txt`), "real");
        writeFileSync(join(sibling, `f${i}.txt`), "sibling");
      }
      const actualOpen = (
        await vi.importActual<typeof FsPromisesModuleNs>("fs/promises")
      ).open;
      const opened: FsPromisesModuleNs.FileHandle[] = [];
      let swapped = false;
      vi.mocked(open).mockImplementation((async (
        p: string,
        ...rest: never[]
      ) => {
        if (dirname(p) === many && !swapped) {
          swapped = true;
          renameSync(many, join(repo2, "moved-away"));
          symlinkSync(sibling, many, "dir");
        }
        const handle = await (actualOpen as (...a: unknown[]) => unknown)(
          p,
          ...rest
        );
        if (dirname(p) === many) {
          opened.push(handle as FsPromisesModuleNs.FileHandle);
        }
        return handle;
      }) as never);

      await downloadAsset(repo2, repo2);
      vi.mocked(open).mockImplementation(actualOpen as never);

      const entries = await zipEntries();
      expect(Object.keys(entries).filter((k) => k.startsWith("many/"))).toEqual(
        ["many/"]
      );
      expect(entries["ok.txt"]).toBe("ok");
      expect(opened.length).toBeGreaterThan(0);
      expect(opened.every((handle) => handle.fd === -1)).toBe(true);
    });

    it("skips a directory replaced by a symlink before it is read", async () => {
      const target = join(repo2, "victimdir");
      const actualReaddir = (
        await vi.importActual<typeof FsPromisesModuleNs>("fs/promises")
      ).readdir;
      vi.mocked(readdir).mockImplementation((async (
        p: string,
        ...rest: never[]
      ) => {
        if (p === target) {
          renameSync(target, join(repo2, "moved-away"));
          symlinkSync(outside, target, "dir");
        }
        return (actualReaddir as (...a: unknown[]) => unknown)(p, ...rest);
      }) as never);

      await downloadAsset(repo2, repo2);
      vi.mocked(readdir).mockImplementation(actualReaddir as never);

      expect(await zipEntries()).toEqual({
        "ok.txt": "ok",
        "victim.txt": "victim-content",
        "victimdir/": null,
      });
    });

    it("skips a directory swapped for an in-repository sibling before it is read", async () => {
      mkdirSync(join(repo2, "sibling"));
      writeFileSync(join(repo2, "sibling", "sibling-content.txt"), "sibling");
      const target = join(repo2, "victimdir");
      const actualReaddir = (
        await vi.importActual<typeof FsPromisesModuleNs>("fs/promises")
      ).readdir;
      vi.mocked(readdir).mockImplementation((async (
        p: string,
        ...rest: never[]
      ) => {
        if (p === target) {
          renameSync(target, join(repo2, "moved-away"));
          symlinkSync(join(repo2, "sibling"), target, "dir");
        }
        return (actualReaddir as (...a: unknown[]) => unknown)(p, ...rest);
      }) as never);

      await downloadAsset(repo2, repo2);
      vi.mocked(readdir).mockImplementation(actualReaddir as never);

      expect(await zipEntries()).toEqual({
        "ok.txt": "ok",
        "victim.txt": "victim-content",
        "victimdir/": null,
        "sibling/": null,
        "sibling/sibling-content.txt": "sibling",
      });
    });
  });
});
