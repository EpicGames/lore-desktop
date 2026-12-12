// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { once } from "node:events";
import fs from "node:fs";
import {
  access,
  constants,
  lstat,
  open,
  readdir,
  stat,
  unlink,
} from "node:fs/promises";
import path from "node:path";
import { finished, pipeline } from "node:stream/promises";

import { dialog } from "electron";
import yazl from "yazl";

import {
  assertNotMetadataPath,
  hasMetadataSegment,
} from "../utils/repositoryMetadataPath";
import {
  isRealPathInsideRoot,
  realpathWithVfsFallback,
  reconcileRealPaths,
} from "../utils/resolveInsideDirectory";

export const downloadAsset = async (
  sourcePath: string,
  repositoryRoot: string
): Promise<void> => {
  const repositoryReal = await realpathWithVfsFallback(repositoryRoot);

  const { canceled, filePaths } = await dialog.showOpenDialog({
    title: "Select destination folder",
    properties: ["openDirectory", "createDirectory"],
  });

  if (canceled || !filePaths.length) {
    return;
  }

  const destDir = filePaths[0];

  if (!(await isInsideRoot(repositoryRoot, repositoryReal, sourcePath))) {
    throw new Error("Selected path is outside the repository");
  }

  const isRepositoryRoot =
    path.resolve(sourcePath) === path.resolve(repositoryRoot);
  const selected = await lstat(sourcePath, { bigint: true });
  if (selected.isSymbolicLink() && !isRepositoryRoot) {
    throw new Error("Selected path is a symbolic link");
  }
  await assertNotMetadataPath(repositoryRoot, sourcePath);

  if (selected.isDirectory()) {
    const identity = await selectedIdentity(sourcePath, selected);
    const folderName = path.basename(sourcePath);
    const zipName = `${folderName}.zip`;
    const destPathBase = path.join(destDir, zipName);
    const destPath = await getUniquePath(destPathBase);

    await createZipFromDirectory(
      sourcePath,
      destPath,
      repositoryRoot,
      repositoryReal,
      identity,
      selected.isSymbolicLink()
    );
  } else {
    await copySingleFile(sourcePath, destDir, {
      sourceDir: repositoryRoot,
      rootReal: repositoryReal,
      repositoryRoot,
      repositoryReal,
    });
  }
};

async function pathExists(path: string) {
  try {
    await access(path, constants.F_OK);
    return true;
  } catch {
    return false;
  }
}

async function getUniquePath(basePath: string): Promise<string> {
  if (!(await pathExists(basePath))) return basePath;

  const dir = path.dirname(basePath);
  const ext = path.extname(basePath);
  const baseName = path.basename(basePath, ext);

  let index = 1;
  while (index < 10_000) {
    const newFileName = path.join(dir, `${baseName} (${index})${ext}`);
    if (!(await pathExists(newFileName))) {
      return newFileName;
    }
    index++;
  }

  throw new Error("Could not find a unique file name");
}

interface ExportScope {
  sourceDir: string;
  rootReal: string;
  repositoryRoot: string;
  repositoryReal: string;
}

async function copySingleFile(
  sourcePath: string,
  destDir: string,
  scope: ExportScope
) {
  const opened = await openVerifiedFile(sourcePath, scope);
  if (!opened) {
    throw new Error("Selected file changed during export");
  }
  try {
    const fileName = path.basename(sourcePath);
    const destPath = await getUniquePath(path.join(destDir, fileName));
    const outStream = fs.createWriteStream(destPath, { flags: "wx" });
    await once(outStream, "open");
    try {
      await pipeline(
        opened.handle.createReadStream({ autoClose: false }),
        outStream
      );
    } catch (err) {
      await unlink(destPath).catch(() => {});
      throw err;
    }
  } finally {
    await opened.handle.close().catch(() => {});
  }
}

interface ZipWriterState {
  activeStream: fs.ReadStream | null;
  writeError: unknown;
  hasWriteError: boolean;
}

async function createZipFromDirectory(
  sourceDir: string,
  outPath: string,
  repositoryRoot: string,
  repositoryReal: string,
  identity: Identity,
  followRoot: boolean
): Promise<void> {
  const rootReal = await validateRoot(
    sourceDir,
    repositoryRoot,
    repositoryReal,
    identity,
    followRoot
  );
  const scope: ExportScope = {
    sourceDir,
    rootReal,
    repositoryRoot,
    repositoryReal,
  };
  const zipfile = new yazl.ZipFile();
  const outStream = fs.createWriteStream(outPath, { flags: "wx" });
  await once(outStream, "open");
  const state: ZipWriterState = {
    activeStream: null,
    writeError: null,
    hasWriteError: false,
  };
  const written = pipeline(zipfile.outputStream, outStream);
  written.catch((err: unknown) => {
    state.writeError = err;
    state.hasWriteError = true;
    state.activeStream?.destroy(
      err instanceof Error ? err : new Error(String(err))
    );
  });
  try {
    await addDirectoryToZip(
      zipfile,
      sourceDir,
      scope,
      identity,
      state,
      followRoot
    );
    if (state.hasWriteError) {
      throw state.writeError;
    }
    zipfile.end();
    await written;
  } catch (err) {
    const writeFailed = state.hasWriteError;
    zipfile.end();
    state.activeStream?.destroy();
    outStream.destroy();
    await written.catch(() => {});
    await unlink(outPath).catch(() => {});
    throw writeFailed ? state.writeError : err;
  }
}

async function validateRoot(
  sourceDir: string,
  repositoryRoot: string,
  repositoryReal: string,
  identity: Identity,
  followRoot: boolean
): Promise<string> {
  const rootReal = await realpathWithVfsFallback(sourceDir);
  if (
    !(await isRealPathInsideRoot(
      repositoryRoot,
      repositoryReal,
      sourceDir,
      rootReal
    ))
  ) {
    throw new Error("Selected path is outside the repository");
  }
  await assertNotMetadataPath(repositoryRoot, sourceDir);
  const realIdentity = await stat(rootReal, { bigint: true });
  if (
    !sameIdentity(realIdentity, identity) ||
    !(await stillSame(sourceDir, identity, followRoot))
  ) {
    throw new Error("Selected directory changed during export");
  }
  return rootReal;
}

interface Identity {
  dev: bigint;
  ino: bigint;
}

function sameIdentity(current: Identity, expected: Identity): boolean {
  if (current.ino === 0n && expected.ino === 0n) {
    return true;
  }
  return current.dev === expected.dev && current.ino === expected.ino;
}

async function selectedIdentity(
  sourcePath: string,
  selected: fs.BigIntStats
): Promise<Identity> {
  const st = selected.isSymbolicLink()
    ? await stat(sourcePath, { bigint: true })
    : selected;
  return { dev: st.dev, ino: st.ino };
}

async function stillSame(target: string, id: Identity, follow: boolean) {
  try {
    const st = follow
      ? await stat(target, { bigint: true })
      : await lstat(target, { bigint: true });
    return st.isDirectory() && !st.isSymbolicLink() && sameIdentity(st, id);
  } catch {
    return false;
  }
}

async function isInsideRoot(root: string, rootReal: string, target: string) {
  try {
    const real = await realpathWithVfsFallback(target);
    return await isRealPathInsideRoot(root, rootReal, target, real);
  } catch {
    return false;
  }
}

async function isExportable(target: string, scope: ExportScope) {
  try {
    const real = await realpathWithVfsFallback(target);
    if (
      !(await isRealPathInsideRoot(
        scope.sourceDir,
        scope.rootReal,
        target,
        real
      ))
    ) {
      return false;
    }
    const reconciled = await reconcileRealPaths(
      scope.repositoryRoot,
      scope.repositoryReal,
      target,
      real
    );
    return (
      reconciled !== null &&
      !hasMetadataSegment(reconciled.realRoot, reconciled.realTarget)
    );
  } catch {
    return false;
  }
}

const EXPORT_OPEN_FLAGS =
  fs.constants.O_RDONLY |
  (fs.constants.O_NONBLOCK ?? 0) |
  (fs.constants.O_NOFOLLOW ?? 0);

const SKIPPABLE_OPEN_ERRORS = ["ELOOP", "ENOENT"];

function isSkippableOpenError(err: unknown): boolean {
  return SKIPPABLE_OPEN_ERRORS.includes(
    (err as NodeJS.ErrnoException)?.code ?? ""
  );
}

async function openVerifiedFile(abs: string, scope: ExportScope) {
  let handle;
  try {
    handle = await open(abs, EXPORT_OPEN_FLAGS);
  } catch (err) {
    if (isSkippableOpenError(err)) return null;
    throw err;
  }
  try {
    const st = await handle.stat({ bigint: true });
    const link = await lstat(abs, { bigint: true });
    if (
      !st.isFile() ||
      link.isSymbolicLink() ||
      !sameIdentity(link, st) ||
      !(await isExportable(abs, scope))
    ) {
      await handle.close();
      return null;
    }
    return { handle, st };
  } catch {
    await handle.close();
    return null;
  }
}

async function addDirectoryToZip(
  zipfile: yazl.ZipFile,
  dir: string,
  scope: ExportScope,
  dirIdentity: Identity,
  state: ZipWriterState,
  follow = false
): Promise<void> {
  if (state.hasWriteError) return;
  if (
    !(await isExportable(dir, scope)) ||
    !(await stillSame(dir, dirIdentity, follow))
  ) {
    return;
  }
  const entries = await readdir(dir, { withFileTypes: true });
  if (
    state.hasWriteError ||
    !(await isExportable(dir, scope)) ||
    !(await stillSame(dir, dirIdentity, follow))
  ) {
    return;
  }

  const isLiveDir = () => stillSame(dir, dirIdentity, follow);
  for (const run of groupFileRuns(entries)) {
    if (state.hasWriteError) return;
    if (run.kind === "files") {
      const keepGoing = await addFilesToZip(
        zipfile,
        run.names.map((name) => path.join(dir, name)),
        scope,
        isLiveDir,
        state
      );
      if (!keepGoing) return;
      continue;
    }
    const abs = path.join(dir, run.name);
    const rel = toZipPath(scope.sourceDir, abs);
    if (!(await isLiveDir())) return;
    let childIdentity: Identity;
    try {
      const st = await lstat(abs, { bigint: true });
      if (!st.isDirectory() || st.isSymbolicLink()) {
        continue;
      }
      childIdentity = { dev: st.dev, ino: st.ino };
    } catch {
      continue;
    }
    if (!(await isExportable(abs, scope))) continue;
    zipfile.addEmptyDirectory(rel.endsWith("/") ? rel : rel + "/");
    await addDirectoryToZip(zipfile, abs, scope, childIdentity, state);
  }
}

type EntryRun =
  | { kind: "files"; names: string[] }
  | { kind: "directory"; name: string };

function groupFileRuns(entries: fs.Dirent[]): EntryRun[] {
  const runs: EntryRun[] = [];
  for (const entry of entries) {
    if (entry.isDirectory()) {
      runs.push({ kind: "directory", name: entry.name });
    } else if (entry.isFile()) {
      const last = runs.at(-1);
      if (last?.kind === "files") last.names.push(entry.name);
      else runs.push({ kind: "files", names: [entry.name] });
    }
  }
  return runs;
}

function toZipPath(rootDir: string, abs: string): string {
  return path.relative(rootDir, abs).replace(/\\/g, "/");
}

const FILE_VERIFY_LOOKAHEAD = 16;

type PendingFile = {
  opened: Awaited<ReturnType<typeof openVerifiedFile>>;
  dirLive: boolean;
  error?: unknown;
};

async function addFilesToZip(
  zipfile: yazl.ZipFile,
  files: string[],
  scope: ExportScope,
  isLiveDir: () => Promise<boolean>,
  state: ZipWriterState
): Promise<boolean> {
  const verify = async (abs: string): Promise<PendingFile> => {
    try {
      const opened = await openVerifiedFile(abs, scope);
      return { opened, dirLive: opened ? await isLiveDir() : true };
    } catch (error) {
      return { opened: null, dirLive: true, error };
    }
  };
  const pending: Promise<PendingFile>[] = [];
  let next = 0;
  const fill = () => {
    while (next < files.length && pending.length < FILE_VERIFY_LOOKAHEAD) {
      pending.push(verify(files[next++]));
    }
  };
  const closePending = async () => {
    const rest = await Promise.all(pending.splice(0));
    await Promise.all(
      rest.map(({ opened }) => opened?.handle.close().catch(() => {}))
    );
  };

  fill();
  try {
    for (const abs of files) {
      const { opened, dirLive, error } = await pending.shift()!;
      if (error) throw error;
      fill();
      if (!opened) continue;
      if (state.hasWriteError || !dirLive) {
        await opened.handle.close().catch(() => {});
        return false;
      }
      const stream = opened.handle.createReadStream();
      state.activeStream = stream;
      try {
        zipfile.addReadStream(stream, toZipPath(scope.sourceDir, abs), {
          mtime: opened.st.mtime,
          mode: Number(opened.st.mode),
        });
        await finished(stream);
      } finally {
        if (state.activeStream === stream) {
          state.activeStream = null;
        }
      }
    }
    return true;
  } finally {
    await closePending();
  }
}
