// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { type SliceRepository } from "@renderer/state/slices/repositoriesSlice";

export function filterRepositoriesByQuery(
  repos: SliceRepository[],
  query: string
): SliceRepository[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return repos;
  return repos.filter((repo) =>
    repo.repositoryName.toLowerCase().includes(needle)
  );
}
