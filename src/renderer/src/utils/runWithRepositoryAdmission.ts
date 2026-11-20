// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { getRepositoryEntryKey } from "@renderer/state/slices/repositoriesSlice";

import type { SliceRepository } from "@renderer/state/slices/repositoriesSlice";
import type {
  RepositoryActionRefusal,
  RepositoryActionResult,
} from "@shared/fs";

// "declined" has none: the user just cancelled main's dialog. "busy" has none:
// main's dialog for the same delete is already open.
const REFUSAL_MESSAGE_KEYS = {
  "not-registered": "repositories.refusal.notRegistered",
  "not-a-repository": "repositories.refusal.notARepository",
  refused: "repositories.refusal.refused",
  changed: "repositories.refusal.changed",
  "trash-failed": "repositories.refusal.trashFailed",
  declined: null,
  busy: null,
} as const satisfies Record<RepositoryActionRefusal, string | null>;

export const refusalMessageKey = (reason: RepositoryActionRefusal) =>
  REFUSAL_MESSAGE_KEYS[reason];

// Main acts only on repositories it registered; entries listed before it kept
// that registry come back "not-registered". Main then asks the user itself and,
// if they accept, the action is retried once.
export async function runWithRepositoryAdmission(
  repo: SliceRepository,
  action: (key: string) => Promise<RepositoryActionResult>
): Promise<RepositoryActionResult> {
  const key = getRepositoryEntryKey(repo);
  const first = await action(key);
  if (first.ok || first.reason !== "not-registered") return first;

  const admission = await window.api.confirmRepositoryAdmission(
    key,
    repo.repositoryPath
  );
  if (!admission.ok) return admission;
  return action(key);
}
