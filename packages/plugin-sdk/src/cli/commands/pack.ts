// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// The `pack` command: zips a built plugin into an installable archive.

import { randomBytes } from "node:crypto";
import {
  closeSync,
  constants,
  createWriteStream,
  existsSync,
  openSync,
  readdirSync,
  renameSync,
  rmSync,
} from "node:fs";
import path from "node:path";

import { ZipFile } from "yazl";

import { describeManifestError, parseManifest } from "../../manifest";
import { CliCommandError } from "../args";
import { isDirectory } from "../fsHelpers";
import { log } from "../log";
import { assertEngineRange } from "../manifestChecks";
import { assertNotSymlink, lstatOrNull } from "../symlinks";
import { expandHome } from "../target";

import type { PluginManifest } from "../../types";
import type { PackCommandOptions } from "../args";

interface ZipEntry {
  readonly realPath: string;
  readonly zipPath: string;
}

function declaredEntries(manifest: PluginManifest): string[] {
  return manifest.renderer === undefined
    ? [manifest.main]
    : [manifest.main, manifest.renderer];
}

// A zip that installs but cannot load is worse than a refused pack, so every
// entry the manifest declares has to be on disk before anything is written.
function assertBuilt(pluginDir: string, manifest: PluginManifest): void {
  // The root inputs are taken by path and yazl reads through symlinks; nested
  // symlinks under dist/ are skipped by walkFiles, so a symlinked declared
  // entry would otherwise pass this check and then be missing from the zip.
  for (const rel of ["package.json", "README.md", "dist"]) {
    assertNotSymlink(path.join(pluginDir, rel), rel, "pack");
  }

  if (!isDirectory(path.join(pluginDir, "dist"))) {
    throw new CliCommandError(
      `No dist/ in ${pluginDir}. Run \`lore-plugin build\` first.`
    );
  }

  for (const rel of declaredEntries(manifest)) {
    const absPath = path.join(pluginDir, rel);
    assertNotSymlink(absPath, rel, "pack");
    if (lstatOrNull(absPath)?.isFile()) continue;
    throw new CliCommandError(
      `${rel} is declared in package.json but missing. ` +
        "Run `lore-plugin build` first."
    );
  }
}

// Belt and braces over assertBuilt: whatever the walk did, the archive must
// hold every entry the manifest points the host at.
function assertDeclaredEntriesCollected(
  manifest: PluginManifest,
  entries: readonly ZipEntry[]
): void {
  const zipPaths: Record<string, true> = Object.create(null);
  for (const entry of entries) zipPaths[entry.zipPath] = true;

  for (const rel of declaredEntries(manifest)) {
    const zipPath = rel.split(path.sep).join("/");
    if (zipPaths[zipPath]) continue;
    throw new CliCommandError(
      `${rel} is declared in package.json but was not collected for the archive.`
    );
  }
}

function walkFiles(dir: string): string[] {
  const files: string[] = [];

  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const absPath = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walkFiles(absPath));
    else if (entry.isFile()) files.push(absPath);
  }

  return files;
}

function distZipPath(distDir: string, realPath: string): string {
  return `dist/${path.relative(distDir, realPath).split(path.sep).join("/")}`;
}

// Deterministic archive order: code-unit comparison, not locale collation.
function byZipPath(a: ZipEntry, b: ZipEntry): number {
  if (a.zipPath < b.zipPath) return -1;
  return a.zipPath > b.zipPath ? 1 : 0;
}

// package.json, README.md and dist/ are the only paths walked, which is what
// excludes src/, node_modules/ and anything else in the plugin directory by
// construction rather than by filter.
function collectEntries(pluginDir: string): ZipEntry[] {
  const entries: ZipEntry[] = [
    { realPath: path.join(pluginDir, "package.json"), zipPath: "package.json" },
  ];

  // The scaffold always writes one, but an author is free to delete it.
  const readme = path.join(pluginDir, "README.md");
  if (existsSync(readme)) {
    entries.push({ realPath: readme, zipPath: "README.md" });
  }

  const distDir = path.join(pluginDir, "dist");
  for (const realPath of walkFiles(distDir)) {
    // JS source maps — the only kind build emits — describe a source tree the
    // archive does not ship. Any other .map is the author's own resource and
    // stays: a plugin shipping resources/level.map must still load it.
    if (realPath.endsWith(".js.map")) continue;
    entries.push({ realPath, zipPath: distZipPath(distDir, realPath) });
  }

  return entries.sort(byZipPath);
}

// Path separators, the printable characters Windows forbids in a file name,
// and every Unicode control character (NUL, C0, DEL, C1); the archive has to
// be writable on every platform the plugin may be packed on.
const UNSAFE_FILE_NAME_CHARACTER = /[\\/<>:"|?*]|\p{Cc}/u;

function hasUnsafeFileNameCharacter(value: string): boolean {
  return UNSAFE_FILE_NAME_CHARACTER.test(value);
}

// manifest.id is @scope/name — PLUGIN_NAME_PATTERN has already rejected
// everything else, an unscoped name included. version has not: parseManifest
// only requires a non-empty string, so a version carrying a separator would
// steer the write out of the plugin directory, and one carrying NUL would make
// the write throw a raw Node error.
function zipFileName(manifest: PluginManifest): string {
  const [scope, name] = manifest.id.slice(1).split("/");
  const zipName = `${scope}-${name}-${manifest.version}.zip`;

  if (
    zipName !== path.basename(zipName) ||
    hasUnsafeFileNameCharacter(manifest.version)
  ) {
    throw new CliCommandError(
      `package.json "version" ${JSON.stringify(manifest.version)} cannot be ` +
        "used in a file name."
    );
  }

  return zipName;
}

// The archive is assembled under a fresh name beside the final one so a failed
// pack can never leave a truncated archive where a good one was. O_EXCL means
// the name is ours or the open fails, so an existing entry of any kind — link
// included — refuses rather than being written through; O_NOFOLLOW is belt and
// braces on POSIX, and Windows has neither problem with a random name.
export function openTempOutput(tmpPath: string): number {
  const noFollow = constants.O_NOFOLLOW ?? 0;

  return openSync(
    tmpPath,
    constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | noFollow,
    0o666
  );
}

// autoClose hands the fd's lifetime to the stream — closed on finish, on error
// and on destroy — so only a throwing constructor leaves it to us.
function openOutputStream(fd: number, filePath: string) {
  try {
    return createWriteStream(filePath, { fd, autoClose: true });
  } catch (error) {
    closeSync(fd);
    throw error;
  }
}

// The temp file is ours to remove, but a cleanup that fails must not hide the
// error that got us here — and inside the "close" callback a throw would
// escape the promise entirely.
function removeTempQuietly(tmpPath: string): void {
  try {
    rmSync(tmpPath, { force: true });
  } catch {
    // The primary failure is what the author needs to see.
  }
}

// yazl reports a read failure on the ZipFile rather than on outputStream, so
// watching only the streams would hang forever on a file that vanished
// mid-pack — and the unhandled "error" event would take the process with it.
async function writeZip(
  entries: readonly ZipEntry[],
  outPath: string,
  zipName: string
): Promise<void> {
  const zip = new ZipFile();
  // Same directory as outPath, so the rename that publishes the archive is a
  // single-filesystem one and therefore atomic. Not a .zip name: nothing
  // should mistake a half-written temp file for an installable archive.
  const tmpPath = path.join(
    path.dirname(outPath),
    `.${zipName}.${randomBytes(6).toString("hex")}.tmp`
  );
  // An unwritable plugin dir fails here, before any entry is read; it gets the
  // same rendering as a failure mid-stream rather than a raw stack trace.
  let fd: number;
  try {
    fd = openTempOutput(tmpPath);
  } catch (error) {
    throw new CliCommandError(
      `Failed to write ${zipName}: ${(error as Error).message}`
    );
  }
  let output: ReturnType<typeof openOutputStream>;
  try {
    output = openOutputStream(fd, tmpPath);
  } catch (error) {
    removeTempQuietly(tmpPath);
    throw error;
  }

  const written = new Promise<void>((resolve, reject) => {
    let failure: Error | undefined;

    // A ZipFile error reaches neither stream, so destroying the output here is
    // what releases the fd; everything else waits for "close", which is the
    // one event both the success and the failure path end on.
    const fail = (error: Error): void => {
      failure ??= error;
      output.destroy();
    };

    zip.on("error", fail);
    zip.outputStream.on("error", fail);
    output.on("error", fail);
    // "close", not "finish": with autoClose that is when the fd is actually
    // released, and renaming or unlinking a still-open file fails on Windows.
    output.on("close", () => {
      if (failure) {
        removeTempQuietly(tmpPath);
        reject(
          new CliCommandError(`Failed to write ${zipName}: ${failure.message}`)
        );
        return;
      }

      try {
        renameSync(tmpPath, outPath);
        resolve();
      } catch (error) {
        removeTempQuietly(tmpPath);
        reject(
          new CliCommandError(
            `Failed to write ${zipName}: ${(error as Error).message}`
          )
        );
      }
    });
    zip.outputStream.pipe(output);
  });

  for (const entry of entries) {
    zip.addFile(entry.realPath, entry.zipPath);
  }
  zip.end();

  await written;
}

export async function runPack(options: PackCommandOptions): Promise<void> {
  const pluginDir = path.resolve(process.cwd(), expandHome(options.dir));
  if (!isDirectory(pluginDir)) {
    throw new CliCommandError(`Not a directory: ${pluginDir}`);
  }

  const result = parseManifest(pluginDir, "dev");
  if (!result.ok) {
    throw new CliCommandError(describeManifestError(result.error));
  }

  const { manifest } = result;
  log(`packing ${manifest.id} ${manifest.version}`);

  // A dist/ can be packed without ever going through build, so the engine
  // range is checked here too: the host rejects an unparseable one at install.
  assertEngineRange(pluginDir, manifest);
  assertBuilt(pluginDir, manifest);

  const zipName = zipFileName(manifest);
  const outPath = path.join(pluginDir, zipName);
  // The output path is author-controlled too, and a symlink there points at
  // something the pack has no business rewriting. This lstat is the refusal
  // for a link already present; one planted after it is replaced by the
  // rename, which swaps the directory entry rather than writing through it.
  assertNotSymlink(outPath, zipName, "write");
  const entries = collectEntries(pluginDir);
  assertDeclaredEntriesCollected(manifest, entries);
  await writeZip(entries, outPath, zipName);

  log(`wrote ${zipName} (${entries.length} files)`);
}
