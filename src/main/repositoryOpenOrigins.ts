// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { admitRepository } from "./fs/repositoryRegistry";
import { isRepositoryRoot } from "./utils/repositoryRoot";

type OpenSource = "menu-open" | "second-instance" | "cli";
type IsRepository = (repoPath: string) => Promise<boolean>;

// Only a path main would load: the same shared marker-or-SDK check
// setRepositoryPathAndInitFS uses (repositoryRoot.ts). Checked here because
// opening may hand the path to another instance, so this one never learns
// whether it loaded. Not awaited: registration must not delay opening.
async function admitIfRepository(
  rawPath: string,
  source: OpenSource,
  isRepository: IsRepository
): Promise<void> {
  if (rawPath && (await isRepositoryRoot(rawPath, isRepository))) {
    admitRepository(rawPath, source);
  }
}

// The routes into handleOpenRepo, split by whether the path came from the user
// through something main controls. Open Recent does not register: its list is
// filled by LOAD_REPOSITORY, which the renderer drives.
export function createRepositoryOpenHandlers(
  openRepository: (rawPath: string) => void,
  isRepository: IsRepository
) {
  const admitAndOpen = (source: OpenSource) => (rawPath: string) => {
    void admitIfRepository(rawPath, source, isRepository);
    openRepository(rawPath);
  };
  return {
    openFromMenuDialog: admitAndOpen("menu-open"),
    openFromSecondInstance: admitAndOpen("second-instance"),
    openRecent: (rawPath: string) => openRepository(rawPath),
  };
}

// A spawned instance gets its path from the instance that spawned it, which
// already admitted it if it was entitled to (Open Recent spawns one too).
export function admitCommandLineRepository(
  rawPath: string,
  isSpawnedInstance: boolean,
  isRepository: IsRepository
): void {
  if (!isSpawnedInstance) void admitIfRepository(rawPath, "cli", isRepository);
}
