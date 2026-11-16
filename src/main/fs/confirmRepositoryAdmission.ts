// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { hashRepositoryPath } from "@shared/hashRepositoryPath";
import log from "electron-log";

import {
  admitRepository,
  checkAdmissible,
  findKnownRepository,
} from "./repositoryRegistry";
import { displayPath } from "../utils/displayPath";

import type { RepositoryActionResult } from "@shared/fs";

function refuse(rawPath: unknown): RepositoryActionResult {
  log.warn(`Refused to offer repository registration: ${displayPath(rawPath)}`);
  return { ok: false, reason: "refused" };
}

// Re-admits a list entry that predates the registry. The renderer's path is
// only a proposal: main normalises and checks it, then asks the user in its own
// native dialog naming the normalised path, so nothing the renderer says alone
// can register a path. askUser receives the path made safe for display.
export async function confirmRepositoryAdmission(
  key: unknown,
  rawPath: unknown,
  askUser: (shownPath: string) => Promise<boolean>
): Promise<RepositoryActionResult> {
  if (findKnownRepository(key)) return { ok: true };

  // Pre-registry keys hash the path as the renderer stored it, never
  // realpath'd (/var vs /private/var, Windows casing). Binding the key to
  // exactly that path means a renderer cannot attach a key to another folder.
  if (
    typeof key !== "string" ||
    typeof rawPath !== "string" ||
    hashRepositoryPath(rawPath) !== key
  ) {
    return refuse(rawPath);
  }
  const admissible = checkAdmissible(rawPath);
  if (!admissible) return refuse(rawPath);

  if (!(await askUser(displayPath(admissible.path)))) {
    return { ok: false, reason: "declined" };
  }
  // Under both keys: the renderer's, so this entry resolves, and the
  // canonical one every other route looks up.
  return admitRepository(admissible.path, "confirmed", key)
    ? { ok: true }
    : { ok: false, reason: "refused" };
}
