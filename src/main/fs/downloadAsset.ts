// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { once } from "node:events";
import fs from "node:fs";
import { access, constants, lstat, readdir, unlink } from "node:fs/promises";
import path from "node:path";
import { finished, pipeline } from "node:stream/promises";

import { dialog } from "electron";
import yazl from "yazl";

import {
  directoryIdentity,
  type ExportScope,
  type Identity,
  isExportable,
  isInsideRoot,
  openVerifiedFile,
  selectedIdentity,
  stillSame,
  validateRoot,
  verifyFilesAhead,
} from "./exportFileChecks";
import { uiStrings } from "../uiStrings";
import { assertNotMetadataPath } from "../utils/repositoryMetadataPath";
import { realpathWithVfsFallback } from "../utils/resolveInsideDirectory";

export const downloadAsset = async (
  sourcePath: string,
  repositoryRoot: string
): Promise<void> => {
  const repositoryReal = await realpathWithVfsFallback(repositoryRoot);

  const { canceled, filePaths } = await dialog.showOpenDialog({
    title: uiStrings().downloadDestination.title,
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
    const childIdentity = await directoryIdentity(abs);
    if (!childIdentity) continue;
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

async function addFilesToZip(
  zipfile: yazl.ZipFile,
  files: string[],
  scope: ExportScope,
  isLiveDir: () => Promise<boolean>,
  state: ZipWriterState
): Promise<boolean> {
  const verified = verifyFilesAhead(files, scope, isLiveDir);
  try {
    for (const abs of files) {
      const { opened, dirLive, error } = await verified.take();
      if (error) throw error;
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
    await verified.closeRest();
  }
}
