// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import fs from "node:fs";
import { copyFile, access, constants, readdir, stat } from "node:fs/promises";
import path from "node:path";

import { dialog } from "electron";
import yazl from "yazl";

export const downloadAsset = async (sourcePath: string): Promise<void> => {
  const { canceled, filePaths } = await dialog.showOpenDialog({
    title: "Select destination folder",
    properties: ["openDirectory", "createDirectory"],
  });

  if (canceled || !filePaths.length) {
    return;
  }

  const destDir = filePaths[0];

  const stats = await stat(sourcePath);
  const isDirectory = stats.isDirectory();

  if (isDirectory) {
    const folderName = path.basename(sourcePath);
    const zipName = `${folderName}.zip`;
    const destPathBase = path.join(destDir, zipName);
    const destPath = await getUniquePath(destPathBase);

    await createZipFromDirectory(sourcePath, destPath);
  } else {
    await copySingleFile(sourcePath, destDir);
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

async function copySingleFile(sourcePath: string, destDir: string) {
  const fileName = path.basename(sourcePath);
  const destPathBase = path.join(destDir, fileName);
  const destPath = await getUniquePath(destPathBase);

  await copyFile(sourcePath, destPath);
}

async function createZipFromDirectory(
  sourceDir: string,
  outPath: string
): Promise<void> {
  // eslint-disable-next-line no-async-promise-executor
  return new Promise<void>(async (resolve, reject) => {
    const zipfile = new yazl.ZipFile();
    const outStream = fs.createWriteStream(outPath);

    zipfile.outputStream
      .pipe(outStream)
      .on("close", () => resolve())
      .on("error", reject);

    try {
      await addDirectoryToZip(zipfile, sourceDir, sourceDir);
      zipfile.end();
    } catch (err) {
      zipfile.end();
      reject(err);
    }
  });
}

async function addDirectoryToZip(
  zipfile: yazl.ZipFile,
  dir: string,
  rootDir: string
): Promise<void> {
  const entries = await readdir(dir, { withFileTypes: true });

  for (const entry of entries) {
    const abs = path.join(dir, entry.name);
    const rel = path.relative(rootDir, abs).replace(/\\/g, "/");

    if (entry.isDirectory()) {
      if (!rel.endsWith("/")) {
        zipfile.addEmptyDirectory(rel + "/");
      } else {
        zipfile.addEmptyDirectory(rel);
      }
      await addDirectoryToZip(zipfile, abs, rootDir);
    } else if (entry.isFile()) {
      zipfile.addFile(abs, rel);
    }
  }
}
