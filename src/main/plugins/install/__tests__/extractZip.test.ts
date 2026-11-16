// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "fs";
import os from "os";
import path from "path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import yazl from "yazl";

import { DEFAULT_EXTRACT_LIMITS, extractZip } from "../extractZip";

let workDir: string;
let dest: string;

beforeEach(() => {
  workDir = mkdtempSync(path.join(os.tmpdir(), "lore-desktop-extract-zip-"));
  dest = path.join(workDir, "out");
  mkdirSync(dest);
});

afterEach(() => {
  rmSync(workDir, { recursive: true, force: true });
});

function zipBytes(build: (zip: yazl.ZipFile) => void): Promise<Buffer> {
  const zip = new yazl.ZipFile();
  build(zip);
  return new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    zip.outputStream.on("data", (chunk: Buffer) => chunks.push(chunk));
    zip.outputStream.on("end", () => resolve(Buffer.concat(chunks)));
    zip.outputStream.on("error", reject);
    zip.end();
  });
}

async function writeZip(
  name: string,
  build: (zip: yazl.ZipFile) => void
): Promise<string> {
  const file = path.join(workDir, name);
  writeFileSync(file, await zipBytes(build));
  return file;
}

// yazl refuses to store traversal, absolute and drive-letter names, so the
// archive is written with a same-length placeholder and the stored name bytes
// are patched afterwards. The name appears twice: local file header and central
// directory. Entries are stored uncompressed so the placeholder cannot also
// appear in the compressed payload.
async function writeZipWithRawName(
  rawName: string,
  content = Buffer.from("evil")
): Promise<string> {
  const placeholder = "Z".repeat(Buffer.byteLength(rawName));
  const bytes = await zipBytes((zip) => {
    zip.addBuffer(content, placeholder, { compress: false });
    zip.addBuffer(Buffer.from("later"), "later.txt", { compress: false });
  });

  const from = Buffer.from(placeholder, "utf8");
  const to = Buffer.from(rawName, "utf8");
  expect(to.length).toBe(from.length);

  let replacements = 0;
  let at = bytes.indexOf(from);
  while (at !== -1) {
    to.copy(bytes, at);
    replacements += 1;
    at = bytes.indexOf(from, at + from.length);
  }
  expect(replacements).toBe(2);

  const file = path.join(workDir, "raw-name.zip");
  writeFileSync(file, bytes);
  return file;
}

describe("extractZip", () => {
  it("extracts nested entries byte-exactly", async () => {
    const file = await writeZip("ok.zip", (zip) => {
      zip.addEmptyDirectory("sub/");
      zip.addBuffer(Buffer.from("alpha"), "sub/a.txt");
      zip.addBuffer(Buffer.from("beta"), "b.txt");
      zip.addBuffer(Buffer.from("gamma"), "sub/deep/c.txt");
    });

    await extractZip(file, dest);

    expect(statSync(path.join(dest, "sub")).isDirectory()).toBe(true);
    expect(readFileSync(path.join(dest, "sub", "a.txt"), "utf8")).toBe("alpha");
    expect(readFileSync(path.join(dest, "b.txt"), "utf8")).toBe("beta");
    expect(readFileSync(path.join(dest, "sub", "deep", "c.txt"), "utf8")).toBe(
      "gamma"
    );
  });

  // The reported name is the one the archive resolves to: a leading backslash
  // is a separator in zip, so it surfaces normalized.
  it.each([
    ["a parent traversal segment", "../escape.txt", "../escape.txt"],
    ["an absolute posix path", "/etc/escape", "/etc/escape"],
    ["a backslash-absolute path", "\\escape.txt", "/escape.txt"],
    ["a drive-letter path", "C:/escape.txt", "C:/escape.txt"],
    ["a null byte", "a\0b.txt", "a\0b.txt"],
  ])("rejects %s and writes nothing", async (_label, rawName, reportedName) => {
    const file = await writeZipWithRawName(rawName);

    await expect(extractZip(file, dest)).rejects.toThrow(
      `Plugin zip contains an unsafe path: ${reportedName}`
    );
    expect(readdirSync(dest)).toEqual([]);
  });

  // i4: validation is a header pass over the whole archive, so an unsafe
  // entry listed after a benign one still leaves the destination untouched.
  it("writes nothing when the unsafe entry comes after a benign one", async () => {
    const placeholder = "ZZZZZZZZZZZZZ";
    const bytes = await zipBytes((zip) => {
      zip.addBuffer(Buffer.from("fine"), "first.txt", { compress: false });
      zip.addBuffer(Buffer.from("evil"), placeholder, { compress: false });
    });
    const from = Buffer.from(placeholder);
    const to = Buffer.from("../escape.txt");
    expect(to.length).toBe(from.length);
    let at = bytes.indexOf(from);
    while (at !== -1) {
      to.copy(bytes, at);
      at = bytes.indexOf(from, at + from.length);
    }
    const file = path.join(workDir, "late-evil.zip");
    writeFileSync(file, bytes);

    await expect(extractZip(file, dest)).rejects.toThrow(
      "Plugin zip contains an unsafe path: ../escape.txt"
    );
    expect(readdirSync(dest)).toEqual([]);
  });

  it("rejects a symlink entry", async () => {
    const file = await writeZip("symlink.zip", (zip) => {
      zip.addBuffer(Buffer.from("/etc/passwd"), "link.txt", {
        mode: 0o120755,
      });
    });

    await expect(extractZip(file, dest)).rejects.toThrow(
      "Plugin zip contains a symlink: link.txt"
    );
    expect(readdirSync(dest)).toEqual([]);
  });

  it("rejects an archive with more entries than the limit", async () => {
    const file = await writeZip("many.zip", (zip) => {
      for (const name of ["a", "b", "c", "d"]) {
        zip.addBuffer(Buffer.from(name), `${name}.txt`);
      }
    });

    await expect(
      extractZip(file, dest, { ...DEFAULT_EXTRACT_LIMITS, maxEntries: 3 })
    ).rejects.toThrow("Plugin zip has too many files (4 > 3)");
    expect(readdirSync(dest)).toEqual([]);
  });

  // A header that under-declares its entry passes the declared-total check,
  // so the streamed byte count is the only thing standing between a small
  // declared size and an unbounded inflate.
  it("rejects an entry that inflates past its declared size", async () => {
    const bytes = await zipBytes((zip) => {
      zip.addBuffer(Buffer.alloc(4096, 0x61), "liar.txt");
    });
    // Local file header: uncompressed size at +22; central directory: +24.
    const local = bytes.indexOf(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
    const central = bytes.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
    expect(local).toBeGreaterThanOrEqual(0);
    expect(central).toBeGreaterThan(local);
    bytes.writeUInt32LE(100, local + 22);
    bytes.writeUInt32LE(100, central + 24);
    const file = path.join(workDir, "liar.zip");
    writeFileSync(file, bytes);

    await expect(extractZip(file, dest)).rejects.toThrow(
      "Plugin zip is too large to unpack"
    );
  });

  describe("progress", () => {
    it("reports a non-decreasing percentage per entry, ending at 100", async () => {
      const file = await writeZip("progress.zip", (zip) => {
        zip.addBuffer(Buffer.alloc(100, 0x61), "a.txt");
        zip.addBuffer(Buffer.alloc(300, 0x62), "b.txt");
        zip.addBuffer(Buffer.alloc(600, 0x63), "c.txt");
      });
      const percents: number[] = [];

      await extractZip(file, dest, DEFAULT_EXTRACT_LIMITS, (p) =>
        percents.push(p)
      );

      expect(percents).toEqual([10, 40, 100]);
    });

    it("counts directory entries as progress without bytes", async () => {
      const file = await writeZip("dirs.zip", (zip) => {
        zip.addEmptyDirectory("sub/");
        zip.addBuffer(Buffer.alloc(50, 0x61), "sub/a.txt");
        zip.addBuffer(Buffer.alloc(50, 0x62), "b.txt");
      });
      const percents: number[] = [];

      await extractZip(file, dest, DEFAULT_EXTRACT_LIMITS, (p) =>
        percents.push(p)
      );

      expect(percents).toEqual([0, 50, 100]);
    });

    it("reports 100 for every entry when the archive declares no bytes", async () => {
      const file = await writeZip("empty-entries.zip", (zip) => {
        zip.addEmptyDirectory("sub/");
        zip.addBuffer(Buffer.alloc(0), "empty.txt");
      });
      const percents: number[] = [];

      await extractZip(file, dest, DEFAULT_EXTRACT_LIMITS, (p) =>
        percents.push(p)
      );

      expect(percents).toEqual([100, 100]);
    });

    it("reports nothing when validation rejects the archive", async () => {
      const file = await writeZipWithRawName("../escape.txt");
      const percents: number[] = [];

      await expect(
        extractZip(file, dest, DEFAULT_EXTRACT_LIMITS, (p) => percents.push(p))
      ).rejects.toThrow("unsafe path");

      expect(percents).toEqual([]);
    });
  });

  it("rejects an archive whose declared size exceeds the limit", async () => {
    const file = await writeZip("big.zip", (zip) => {
      zip.addBuffer(Buffer.alloc(2048, 0x61), "big.txt");
    });

    await expect(
      extractZip(file, dest, { ...DEFAULT_EXTRACT_LIMITS, maxTotalBytes: 1024 })
    ).rejects.toThrow("Plugin zip is too large to unpack");
    expect(readdirSync(dest)).toEqual([]);
  });
});
