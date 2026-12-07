// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreBranchLocation } from "@lore-vcs/sdk/types/enums";
import { describe, expect, it } from "vitest";

import { lastLoadedRepositoryFilteredBranchesSelector } from "../lastLoadedRepositoryCombinedBranches";

const row = (name: string, extra: Record<string, unknown>) =>
  ({ id: name, name, ...extra }) as never;

const branches = [
  row("local-only", { location: LoreBranchLocation.LOCAL }),
  row("pushed", { location: LoreBranchLocation.LOCAL, remoteRevision: "r1" }),
  row("remote-only", { location: LoreBranchLocation.REMOTE }),
];

const names = (list: { name: string }[]) => list.map((b) => b.name);

describe("lastLoadedRepositoryFilteredBranchesSelector", () => {
  it("keeps everything while Local is on", () => {
    const result = lastLoadedRepositoryFilteredBranchesSelector.resultFunc(
      branches,
      { local: true, remote: true, archived: false },
      []
    );

    expect(names(result)).toEqual(["local-only", "pushed", "remote-only"]);
  });

  it("drops branches with no remote copy while Local is off", () => {
    const result = lastLoadedRepositoryFilteredBranchesSelector.resultFunc(
      branches,
      { local: false, remote: true, archived: false },
      []
    );

    expect(names(result)).toEqual(["pushed", "remote-only"]);
  });
});

describe("lastLoadedRepositoryFilteredBranchesSelector archived rows", () => {
  const archivedRows = [
    row("old-feature", {
      isArchived: true,
      location: LoreBranchLocation.LOCAL,
    }),
  ];

  it("archived on appends tombstones after the live branches", () => {
    const result = lastLoadedRepositoryFilteredBranchesSelector.resultFunc(
      branches,
      { local: true, remote: true, archived: true },
      archivedRows
    );

    expect(names(result)).toEqual([
      "local-only",
      "pushed",
      "remote-only",
      "old-feature",
    ]);
    expect(result[3].isArchived).toBe(true);
  });

  it("archived off shows none", () => {
    const result = lastLoadedRepositoryFilteredBranchesSelector.resultFunc(
      branches,
      { local: true, remote: true, archived: false },
      archivedRows
    );

    expect(names(result)).not.toContain("old-feature");
  });
});
