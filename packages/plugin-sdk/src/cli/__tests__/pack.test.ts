// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  chmodSync,
  closeSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { inflateRawSync } from "node:zlib";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { describeManifestError, parseManifest } from "../../manifest";
import { CliCommandError } from "../args";
import { openTempOutput, runPack } from "../commands/pack";

import type { PackCommandOptions } from "../args";

const FIXTURE_PACKAGE_JSON = `${JSON.stringify(
  {
    name: "@acme/fixture",
    version: "1.2.3",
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

const ZIP_NAME = "acme-fixture-1.2.3.zip";

// The renderer entry is split, so its chunks are part of the plugin's code and
// have to be in the archive: a zip holding renderer.js alone installs and then
// fails the first dynamic import.
const CHUNK_ENTRY = "dist/chunks/home-ABCD1234.js";

const PACKED_ENTRIES = [
  "README.md",
  CHUNK_ENTRY,
  "dist/embedded/summary.html",
  "dist/main.js",
  "dist/pages/home.js",
  "dist/renderer.js",
  "dist/vendor/index.html",
  "package.json",
];

const SOURCEMAP = '{"version":3,"sources":[]}\n';

function fixtureFiles(): Record<string, string> {
  return {
    "package.json": FIXTURE_PACKAGE_JSON,
    "README.md": "# @acme/fixture\n",
    [path.join("dist", "main.js")]: "module.exports = {};\n",
    [path.join("dist", "main.js.map")]: SOURCEMAP,
    [path.join("dist", "renderer.js")]:
      'export default null;\nexport const p = () => import("./chunks/home-ABCD1234.js");\n',
    [path.join("dist", "renderer.js.map")]: SOURCEMAP,
    [path.join("dist", "chunks", "home-ABCD1234.js")]: "export default null;\n",
    [path.join("dist", "chunks", "home-ABCD1234.js.map")]: SOURCEMAP,
    [path.join("dist", "pages", "home.js")]: "export default null;\n",
    [path.join("dist", "pages", "home.js.map")]: SOURCEMAP,
    [path.join("dist", "embedded", "summary.html")]:
      "<!doctype html><title>summary</title>\n",
    [path.join("dist", "vendor", "index.html")]:
      "<!doctype html><title>vendor</title>\n",
    // Decoys: an archive containing any of these is a failure.
    [path.join("src", "main.ts")]: "export const MARKER = 1;\n",
    [path.join(
      "node_modules",
      "@lore-vcs",
      "desktop-plugins-sdk",
      "package.json"
    )]: '{"name":"@lore-vcs/desktop-plugins-sdk"}\n',
    "tsconfig.json": "{}\n",
    ".gitignore": "dist\n",
  };
}

const tempDirs: string[] = [];

function tempDir(prefix: string): string {
  const dir = mkdtempSync(path.join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function writeFiles(dir: string, files: Record<string, string>): void {
  for (const [relPath, contents] of Object.entries(files)) {
    const absPath = path.join(dir, relPath);
    mkdirSync(path.dirname(absPath), { recursive: true });
    writeFileSync(absPath, contents, "utf8");
  }
}

function pluginFixture(files: Record<string, string> = fixtureFiles()): string {
  const dir = tempDir("lore-pack-");
  writeFiles(dir, files);
  return dir;
}

function packOptions(dir: string): PackCommandOptions {
  return { command: "pack", dir, help: false };
}

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

interface CentralEntry {
  readonly name: string;
  readonly method: number;
  readonly compressedSize: number;
  readonly localOffset: number;
}

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;
const EOCD_SIZE = 22;
const DEFLATE = 8;

function findEndOfCentralDirectory(zip: Buffer): number {
  for (let at = zip.length - EOCD_SIZE; at >= 0; at--) {
    if (zip.readUInt32LE(at) === EOCD_SIGNATURE) return at;
  }
  throw new Error("no end-of-central-directory record");
}

function readCentralDirectory(zip: Buffer): CentralEntry[] {
  const eocd = findEndOfCentralDirectory(zip);
  const count = zip.readUInt16LE(eocd + 10);
  const entries: CentralEntry[] = [];
  let at = zip.readUInt32LE(eocd + 16);

  for (let i = 0; i < count; i++) {
    if (zip.readUInt32LE(at) !== CENTRAL_SIGNATURE) {
      throw new Error(`no central directory header at ${at}`);
    }
    const nameLength = zip.readUInt16LE(at + 28);
    entries.push({
      name: zip.toString("utf8", at + 46, at + 46 + nameLength),
      method: zip.readUInt16LE(at + 10),
      compressedSize: zip.readUInt32LE(at + 20),
      localOffset: zip.readUInt32LE(at + 42),
    });
    at +=
      46 + nameLength + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32);
  }

  return entries;
}

function entryContents(zip: Buffer, entry: CentralEntry): Buffer {
  const local = entry.localOffset;
  if (zip.readUInt32LE(local) !== LOCAL_SIGNATURE) {
    throw new Error(`no local header at ${local}`);
  }
  const start =
    local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
  const stored = zip.subarray(start, start + entry.compressedSize);

  return entry.method === DEFLATE
    ? inflateRawSync(stored)
    : Buffer.from(stored);
}

function readZip(pluginDir: string): {
  readonly bytes: Buffer;
  readonly entries: CentralEntry[];
} {
  const bytes = readFileSync(path.join(pluginDir, ZIP_NAME));
  return { bytes, entries: readCentralDirectory(bytes) };
}

// Central-directory order, unsorted: PACKED_ENTRIES is already in the sorted
// order the packer promises, so sorting here would hide a nondeterministic
// archive.
function packedNames(pluginDir: string): string[] {
  return readZip(pluginDir).entries.map((entry) => entry.name);
}

function packedContents(pluginDir: string, name: string): Buffer {
  const { bytes, entries } = readZip(pluginDir);
  const entry = entries.find((candidate) => candidate.name === name);
  if (entry === undefined) throw new Error(`${name} was not packed`);
  return entryContents(bytes, entry);
}

function zipsUnder(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const absPath = path.join(dir, entry.name);
    if (entry.isDirectory()) found.push(...zipsUnder(absPath));
    else if (entry.name.endsWith(".zip")) found.push(absPath);
  }
  return found;
}

// Returns the rejection so its type and message can both be asserted; throws
// loudly on a resolved promise so a silently-succeeding pack cannot pass.
async function rejection(promise: Promise<unknown>): Promise<Error> {
  try {
    await promise;
  } catch (error) {
    return error as Error;
  }

  throw new Error("expected runPack to reject, but it resolved");
}

describe("runPack on a built plugin", () => {
  let pluginDir: string;

  beforeEach(async () => {
    pluginDir = pluginFixture();
    await runPack(packOptions(pluginDir));
  });

  it("writes <scope>-<name>-<version>.zip beside package.json", () => {
    expect(existsSync(path.join(pluginDir, ZIP_NAME))).toBe(true);
  });

  it("packs package.json, README.md and dist/ and nothing else", () => {
    expect(packedNames(pluginDir)).toEqual(PACKED_ENTRIES);
  });

  it("stores package.json byte-for-byte at the archive root", () => {
    expect(packedContents(pluginDir, "package.json")).toEqual(
      readFileSync(path.join(pluginDir, "package.json"))
    );
  });

  // dist/ is walked rather than whitelisted, so the chunk directory needs no
  // entry of its own here — this pins that it stays that way.
  it("ships the renderer entry's split chunk but not its map", () => {
    const names = packedNames(pluginDir);

    expect(names).toContain(CHUNK_ENTRY);
    expect(names).not.toContain(`${CHUNK_ENTRY}.map`);
  });

  it("excludes sourcemaps, src/ and node_modules/", () => {
    for (const { name } of readZip(pluginDir).entries) {
      expect(name.endsWith(".js.map")).toBe(false);
      expect(name.startsWith("src/")).toBe(false);
      expect(name.startsWith("node_modules/")).toBe(false);
    }
  });

  // A no-op second run would leave the first archive in place and still match
  // on names alone, so the content of a repacked file is what proves the
  // overwrite.
  it("overwrites a previous archive with the current dist/ contents", async () => {
    const rebuilt = "module.exports = { rebuilt: true };\n";
    writeFileSync(path.join(pluginDir, "dist", "main.js"), rebuilt, "utf8");

    await runPack(packOptions(pluginDir));

    expect(packedNames(pluginDir)).toEqual(PACKED_ENTRIES);
    expect(packedContents(pluginDir, "dist/main.js").toString("utf8")).toBe(
      rebuilt
    );
  });

  // The archive is assembled under a temp name and renamed into place, so a
  // leftover temp file is both clutter in the author's directory and the only
  // visible sign that the rename never happened.
  it("leaves no temp file beside the archive after a successful pack", () => {
    const names = readdirSync(pluginDir);

    expect(names).toContain(ZIP_NAME);
    expect(
      names.filter(
        (name) => name.endsWith(".tmp") || name.startsWith(`.${ZIP_NAME}`)
      )
    ).toEqual([]);
  });
});

// Only a .js.map is a source map the bundler emitted. A *.map that reached
// dist/ from resources/ is content the plugin loads at runtime, so dropping it
// would break the installed plugin and leave no trace of why.
describe("runPack with a non-sourcemap .map file", () => {
  it("keeps a non-sourcemap .map file from resources in the archive", async () => {
    const pluginDir = pluginFixture({
      ...fixtureFiles(),
      [path.join("dist", "level.map")]: "tiles\n",
    });

    await runPack(packOptions(pluginDir));

    const names = packedNames(pluginDir);
    expect(names).toContain("dist/level.map");
    expect(names).not.toContain("dist/main.js.map");
  });
});

describe("runPack without a README.md", () => {
  it("packs the remaining entries and succeeds", async () => {
    const files = fixtureFiles();
    delete files["README.md"];
    const pluginDir = pluginFixture(files);

    await runPack(packOptions(pluginDir));

    expect(packedNames(pluginDir)).toEqual(
      PACKED_ENTRIES.filter((name) => name !== "README.md")
    );
  });
});

describe("runPack failures", () => {
  function manifestFixture(pkg: unknown): string {
    const files = fixtureFiles();
    files["package.json"] = `${JSON.stringify(pkg, null, 2)}\n`;
    return pluginFixture(files);
  }

  async function expectManifestRejection(pluginDir: string): Promise<void> {
    const parsed = parseManifest(pluginDir, "dev");
    expect(parsed.ok).toBe(false);
    const expected = parsed.ok ? "" : describeManifestError(parsed.error);

    const error = await rejection(runPack(packOptions(pluginDir)));
    expect(error).toBeInstanceOf(CliCommandError);
    expect(error.message).toBe(expected);
  }

  it("reports a missing plugin.main in describeManifestError's words", async () => {
    await expectManifestRejection(
      manifestFixture({
        name: "@acme/fixture",
        version: "1.2.3",
        engines: { lore: ">=0.9.0-0 <1.0.0" },
        plugin: { renderer: "dist/renderer.js", access: [] },
      })
    );
  });

  it("reports a name that fails the plugin-name pattern", async () => {
    await expectManifestRejection(
      manifestFixture({
        name: "Fixture",
        version: "1.2.3",
        engines: { lore: ">=0.9.0-0 <1.0.0" },
        plugin: { main: "dist/main.js", access: [] },
      })
    );
  });

  // A dist/ can reach pack without going through build, so the range the host
  // checks at install is refused here too.
  it("refuses an engines.lore that is not a semver range", async () => {
    const pluginDir = manifestFixture({
      name: "@acme/fixture",
      version: "1.2.3",
      engines: { lore: "banana" },
      plugin: {
        main: "dist/main.js",
        renderer: "dist/renderer.js",
        access: [],
      },
    });

    const error = await rejection(runPack(packOptions(pluginDir)));

    expect(error).toBeInstanceOf(CliCommandError);
    expect(error.message).toContain('"engines.lore"');
    expect(error.message).toContain('(got "banana")');
    expect(zipsUnder(pluginDir)).toEqual([]);
  });

  it("refuses a plugin with no dist/", async () => {
    const files = fixtureFiles();
    for (const relPath of Object.keys(files)) {
      if (relPath.startsWith(`dist${path.sep}`)) delete files[relPath];
    }

    const error = await rejection(runPack(packOptions(pluginFixture(files))));
    expect(error).toBeInstanceOf(CliCommandError);
    expect(error.message).toMatch(/No dist\//);
  });

  it("names a declared entry the build did not produce", async () => {
    const files = fixtureFiles();
    delete files[path.join("dist", "renderer.js")];

    const error = await rejection(runPack(packOptions(pluginFixture(files))));
    expect(error).toBeInstanceOf(CliCommandError);
    expect(error.message).toMatch(/dist\/renderer\.js is declared/);
  });

  // parseManifest only requires a non-empty string. A separator would steer
  // the write out of the plugin directory; NUL, controls and the characters
  // Windows forbids would surface as a raw error from createWriteStream or
  // produce an archive no other platform can open. Every refusal must leave
  // no archive behind, anywhere a mangled name could have landed.
  it.each([
    { label: "a path separator", version: "1.2.3/../../escaped" },
    { label: "a backslash", version: "1.2.3\\beta" },
    { label: "NUL", version: "1.2.3\u0000" },
    { label: "a C0 control character", version: "1.2.3\u0007" },
    { label: "DEL", version: "1.2.3\u007f" },
    { label: "a C1 control character", version: "1.2.3\u0085" },
    ...["<", ">", ":", '"', "|", "?", "*"].map((character) => ({
      label: `the Windows-reserved character ${character}`,
      version: `1.2.3${character}beta`,
    })),
  ])("refuses a version containing $label", async ({ version }) => {
    const pluginDir = manifestFixture({
      name: "@acme/fixture",
      version,
      engines: { lore: ">=0.9.0-0 <1.0.0" },
      plugin: { main: "dist/main.js", access: [] },
    });

    const error = await rejection(runPack(packOptions(pluginDir)));
    expect(error).toBeInstanceOf(CliCommandError);
    expect(error.message).toMatch(/cannot be used in a file name/);
    expect(zipsUnder(pluginDir)).toEqual([]);
    expect(existsSync(path.join(path.dirname(pluginDir), "escaped.zip"))).toBe(
      false
    );
  });

  // yazl reads through symlinks and the roots are taken by path, so a cloned
  // plugin could otherwise archive files from outside its own directory.
  it.each(["dist", "README.md", "package.json"])(
    "refuses to pack through a symlinked %s",
    async (rel) => {
      const pluginDir = pluginFixture();
      const target = path.join(tempDir("lore-pack-target-"), rel);
      renameSync(path.join(pluginDir, rel), target);
      symlinkSync(target, path.join(pluginDir, rel));

      const error = await rejection(runPack(packOptions(pluginDir)));
      expect(error).toBeInstanceOf(CliCommandError);
      expect(error.message).toContain(`${rel} is a symbolic link`);
      expect(existsSync(path.join(pluginDir, ZIP_NAME))).toBe(false);
    }
  );

  // existsSync follows the link while walkFiles skips it, so without this
  // check the zip would be written without the very entry the manifest
  // declares — the installable-but-unloadable archive assertBuilt exists to
  // prevent.
  it.each(["dist/main.js", "dist/renderer.js"])(
    "refuses a symlinked declared entry %s and writes no zip",
    async (rel) => {
      const pluginDir = pluginFixture();
      const absPath = path.join(pluginDir, ...rel.split("/"));
      const target = path.join(tempDir("lore-pack-target-"), "real.js");
      renameSync(absPath, target);
      symlinkSync(target, absPath);

      const error = await rejection(runPack(packOptions(pluginDir)));
      expect(error).toBeInstanceOf(CliCommandError);
      expect(error.message).toContain(`${rel} is a symbolic link`);
      expect(zipsUnder(pluginDir)).toEqual([]);
    }
  );

  it("refuses a symlinked output archive and leaves its target untouched", async () => {
    const pluginDir = pluginFixture();
    const target = path.join(tempDir("lore-pack-target-"), "precious.txt");
    writeFileSync(target, "do not touch\n", "utf8");
    symlinkSync(target, path.join(pluginDir, ZIP_NAME));

    const error = await rejection(runPack(packOptions(pluginDir)));

    expect(error).toBeInstanceOf(CliCommandError);
    expect(error.message).toContain(`${ZIP_NAME} is a symbolic link`);
    expect(readFileSync(target, "utf8")).toBe("do not touch\n");
    expect(lstatSync(path.join(pluginDir, ZIP_NAME)).isSymbolicLink()).toBe(
      true
    );
    expect(
      zipsUnder(pluginDir).filter((p) => !lstatSync(p).isSymbolicLink())
    ).toEqual([]);
  });

  // An entry can become unreadable between the build and the pack, and yazl
  // only discovers it once the stream is running. Nothing is allowed to reach
  // the archive's own path until every entry is in, so a previous archive
  // survives a failed re-pack intact rather than being left truncated. Needs
  // an unprivileged uid: root reads a 0o000 file regardless.
  it.skipIf(process.platform === "win32" || process.getuid?.() === 0)(
    "leaves a previous archive byte-identical and no temp file when an entry cannot be read",
    async () => {
      const pluginDir = pluginFixture();
      const previous = path.join(pluginDir, ZIP_NAME);
      writeFileSync(previous, "previous good archive\n", "utf8");
      const unreadable = path.join(pluginDir, "dist", "renderer.js");
      chmodSync(unreadable, 0o000);

      try {
        const error = await rejection(runPack(packOptions(pluginDir)));

        expect(error).toBeInstanceOf(CliCommandError);
        expect(error.message).toMatch(/Failed to write .*\.zip: .*EACCES/);
        expect(readFileSync(previous, "utf8")).toBe("previous good archive\n");
        expect(
          readdirSync(pluginDir).filter((name) => name.endsWith(".tmp"))
        ).toEqual([]);
        expect(zipsUnder(pluginDir)).toEqual([previous]);
      } finally {
        // Restored so the temp directory can be removed.
        chmodSync(unreadable, 0o644);
      }
    }
  );

  it.skipIf(process.platform === "win32" || process.getuid?.() === 0)(
    "reports an unwritable plugin directory as a CliCommandError and writes nothing",
    async () => {
      const pluginDir = pluginFixture();
      chmodSync(pluginDir, 0o555);

      try {
        const error = await rejection(runPack(packOptions(pluginDir)));

        expect(error).toBeInstanceOf(CliCommandError);
        expect(error.message).toMatch(/^Failed to write .*\.zip: /);
        expect(error.message).toContain("EACCES");
        expect(readdirSync(pluginDir)).not.toContain(".tmp");
        expect(zipsUnder(pluginDir)).toEqual([]);
      } finally {
        // Restored so the temp directory can be removed.
        chmodSync(pluginDir, 0o755);
      }
    }
  );

  // The rename, not the open, is what fails here — the branch the other
  // failure cases never reach.
  it("reports a directory at the archive path as a CliCommandError and leaves it in place", async () => {
    const pluginDir = pluginFixture();
    mkdirSync(path.join(pluginDir, ZIP_NAME));
    writeFileSync(
      path.join(pluginDir, ZIP_NAME, "inside.txt"),
      "keep\n",
      "utf8"
    );

    const error = await rejection(runPack(packOptions(pluginDir)));

    expect(error).toBeInstanceOf(CliCommandError);
    expect(error.message).toMatch(/^Failed to write .*\.zip: /);
    expect(existsSync(path.join(pluginDir, ZIP_NAME))).toBe(true);
    expect(
      readFileSync(path.join(pluginDir, ZIP_NAME, "inside.txt"), "utf8")
    ).toBe("keep\n");
    expect(readdirSync(pluginDir).filter((n) => n.endsWith(".tmp"))).toEqual(
      []
    );
  });

  it("rejects a directory that does not exist", async () => {
    const error = await rejection(
      runPack(packOptions(path.join(tempDir("lore-pack-"), "absent")))
    );
    expect(error).toBeInstanceOf(CliCommandError);
    expect(error.message).toMatch(/Not a directory/);
  });
});

// The whole atomic-rename scheme rests on this one primitive: the temp name is
// ours or the open fails. A fallback to opening an existing entry would hand
// the pack whatever a planted link points at, with no refusal anywhere.
describe("openTempOutput", () => {
  it("refuses an existing entry at the temp path, link or file, and touches nothing", () => {
    const dir = tempDir("lore-pack-open-");
    const target = path.join(dir, "precious.txt");
    const linkPath = path.join(dir, ".out.zip.link.tmp");
    writeFileSync(target, "do not touch\n", "utf8");
    symlinkSync(target, linkPath);

    expect(() => openTempOutput(linkPath)).toThrow();
    expect(readFileSync(target, "utf8")).toBe("do not touch\n");
    expect(lstatSync(linkPath).isSymbolicLink()).toBe(true);

    const filePath = path.join(dir, ".out.zip.file.tmp");
    writeFileSync(filePath, "old", "utf8");

    expect(() => openTempOutput(filePath)).toThrow();
    expect(readFileSync(filePath, "utf8")).toBe("old");
  });

  it("creates a fresh empty file and returns a writable fd", () => {
    const tmpPath = path.join(tempDir("lore-pack-open-"), ".out.zip.ab12.tmp");

    const fd = openTempOutput(tmpPath);
    closeSync(fd);

    expect(existsSync(tmpPath)).toBe(true);
    expect(readFileSync(tmpPath).byteLength).toBe(0);
  });
});
