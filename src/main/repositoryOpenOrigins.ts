// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { admitRepository } from "./fs/repositoryRegistry";
import { hasRepositoryMarker } from "./utils/repositoryMarker";

type OpenSource = "menu-open" | "second-instance" | "cli";

// Only a path main would load: the same marker check setRepositoryPathAndInitFS
// applies. Checked here because opening may hand the path to another instance,
// so this one never sees whether it loaded.
function admitIfRepository(rawPath: string, source: OpenSource): void {
  if (rawPath && hasRepositoryMarker(rawPath)) {
    admitRepository(rawPath, source);
  }
}

// The routes into handleOpenRepo, split by whether the path came from the user
// through something main controls. Open Recent does not register: its list is
// filled by LOAD_REPOSITORY, which the renderer drives.
export function createRepositoryOpenHandlers(
  openRepository: (rawPath: string) => void
) {
  const admitAndOpen = (source: OpenSource) => (rawPath: string) => {
    admitIfRepository(rawPath, source);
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
  isSpawnedInstance: boolean
): void {
  if (!isSpawnedInstance) admitIfRepository(rawPath, "cli");
}
