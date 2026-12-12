// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import fs from "node:fs";
import { lstat, open, stat } from "node:fs/promises";

import {
  assertNotMetadataPath,
  hasMetadataSegment,
} from "../utils/repositoryMetadataPath";
import {
  isRealPathInsideRoot,
  realpathWithVfsFallback,
  reconcileRealPaths,
} from "../utils/resolveInsideDirectory";

export interface ExportScope {
  sourceDir: string;
  rootReal: string;
  repositoryRoot: string;
  repositoryReal: string;
}

export interface Identity {
  dev: bigint;
  ino: bigint;
}

function sameIdentity(current: Identity, expected: Identity): boolean {
  if (current.ino === 0n && expected.ino === 0n) {
    return true;
  }
  return current.dev === expected.dev && current.ino === expected.ino;
}

export async function selectedIdentity(
  sourcePath: string,
  selected: fs.BigIntStats
): Promise<Identity> {
  const st = selected.isSymbolicLink()
    ? await stat(sourcePath, { bigint: true })
    : selected;
  return { dev: st.dev, ino: st.ino };
}

export async function directoryIdentity(
  target: string
): Promise<Identity | null> {
  try {
    const st = await lstat(target, { bigint: true });
    if (!st.isDirectory() || st.isSymbolicLink()) return null;
    return { dev: st.dev, ino: st.ino };
  } catch {
    return null;
  }
}

export async function stillSame(
  target: string,
  id: Identity,
  follow: boolean
): Promise<boolean> {
  try {
    const st = follow
      ? await stat(target, { bigint: true })
      : await lstat(target, { bigint: true });
    return st.isDirectory() && !st.isSymbolicLink() && sameIdentity(st, id);
  } catch {
    return false;
  }
}

export async function isInsideRoot(
  root: string,
  rootReal: string,
  target: string
): Promise<boolean> {
  try {
    const real = await realpathWithVfsFallback(target);
    return await isRealPathInsideRoot(root, rootReal, target, real);
  } catch {
    return false;
  }
}

export async function isExportable(
  target: string,
  scope: ExportScope
): Promise<boolean> {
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

export async function validateRoot(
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

export async function openVerifiedFile(abs: string, scope: ExportScope) {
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

const FILE_VERIFY_LOOKAHEAD = 16;

interface PendingFile {
  opened: Awaited<ReturnType<typeof openVerifiedFile>>;
  dirLive: boolean;
  error?: unknown;
}

export function verifyFilesAhead(
  files: string[],
  scope: ExportScope,
  isLiveDir: () => Promise<boolean>
) {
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

  fill();
  return {
    async take(): Promise<PendingFile> {
      const result = await pending.shift()!;
      if (!result.error) fill();
      return result;
    },
    async closeRest(): Promise<void> {
      const rest = await Promise.all(pending.splice(0));
      await Promise.all(
        rest.map(({ opened }) => opened?.handle.close().catch(() => {}))
      );
    },
  };
}
