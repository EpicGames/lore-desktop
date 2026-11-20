// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { constants } from "fs";

import { openRegularFileNoFollow } from "./openRegularFileNoFollow";
import { resolveRepositoryContentPath } from "../utils/repositoryMetadataPath";

// Returns the number of bytes written.
export const saveRepositoryFile = async (
  repositoryPath: string,
  filePath: string,
  content: string
): Promise<number> => {
  // allowMissing: the file may not exist yet. It also passes a dangling symlink
  // leaf (its in-repo parent resolves), so the open below must not follow it or
  // the write would create the link's target outside the repository.
  const fullPath = await resolveRepositoryContentPath(
    repositoryPath,
    filePath,
    { allowMissing: true }
  );

  const buffer = Buffer.from(content, "utf-8");
  const handle = await openRegularFileNoFollow(
    fullPath,
    constants.O_WRONLY | constants.O_CREAT | constants.O_TRUNC
  );
  try {
    await handle.writeFile(buffer);
  } finally {
    await handle.close();
  }
  return buffer.length;
};
