// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { hashRepositoryPath } from "@renderer/utils/hashRepositoryPath";
import { describe, expect, it } from "vitest";

import { currentRepositoryIsScannedSelector } from "../lastLoadedRepositorySelector";

import type { SliceRepository } from "../../slices/repositoriesSlice";
import type { RootState } from "../../store";

const REPO_PATH = "/repo";

// Builds the minimal RootState shape the selector chain reads:
// state.repositories.list[hash] and state.repositories.lastLoadedRepositoryHash.
function makeState(scanState: SliceRepository["scanState"]): RootState {
  const hash = hashRepositoryPath(REPO_PATH);
  return {
    repositories: {
      lastLoadedRepositoryHash: hash,
      list: {
        [hash]: {
          id: "repo-1",
          repositoryPath: REPO_PATH,
          scanState,
        } as unknown as SliceRepository,
      },
    },
  } as unknown as RootState;
}

describe("currentRepositoryIsScannedSelector", () => {
  it("is true only when the repo has completed a scan", () => {
    expect(currentRepositoryIsScannedSelector(makeState("scanned"))).toBe(true);
  });

  it.each(["counting", "unscanned", "scanning", undefined] as const)(
    "is false while scanState is %s",
    (scanState) => {
      expect(currentRepositoryIsScannedSelector(makeState(scanState))).toBe(
        false
      );
    }
  );

  it("is false when there is no loaded repository", () => {
    const state = {
      repositories: { lastLoadedRepositoryHash: "", list: {} },
    } as unknown as RootState;
    expect(currentRepositoryIsScannedSelector(state)).toBe(false);
  });
});
