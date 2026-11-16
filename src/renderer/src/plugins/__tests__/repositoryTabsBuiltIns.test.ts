// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import {
  BUILT_IN_TAB_PRIORITIES,
  buildBuiltInGroups,
  type BuiltInTabsInput,
} from "../repositoryTabsBuiltIns";

const INPUT: BuiltInTabsInput = {
  repoId: "repo-1",
  branchName: "main",
  fileBrowserIcon: null,
  revisionsIcon: null,
  branchesIcon: null,
  fileBrowserLabel: "File Browser",
  revisionsLabel: "Revisions",
  branchesLabel: "Branches",
  fileBrowserPath: "/repository/repo-1/files/main",
  revisionsPath: "/repository/repo-1/revisions",
  branchesPath: "/repository/repo-1/branches",
  branchesViewLabel: "List view",
  branchesViewDescription: "Displays branches as a list",
};

describe("buildBuiltInGroups", () => {
  it("returns three single-view groups in priority order", () => {
    const groups = buildBuiltInGroups(INPUT);
    expect(groups.map((g) => g.id)).toEqual([
      "file-browser",
      "revisions",
      "branches",
    ]);
    for (const group of groups) {
      expect(group.views).toHaveLength(1);
      expect(group.scope).toBe("repository-tabs");
    }
  });

  it("carries each tab's own path on its single built-in view", () => {
    const groups = buildBuiltInGroups(INPUT);
    const byId = Object.fromEntries(groups.map((g) => [g.id, g]));
    expect(byId["file-browser"].views[0].path).toBe(INPUT.fileBrowserPath);
    expect(byId["revisions"].views[0].path).toBe(INPUT.revisionsPath);
    expect(byId["branches"].views[0].path).toBe(INPUT.branchesPath);
  });

  it("exposes the Branches default view label + description", () => {
    const branches = buildBuiltInGroups(INPUT).find((g) => g.id === "branches");
    expect(branches?.label).toBe("Branches");
    expect(branches?.priority).toBe(BUILT_IN_TAB_PRIORITIES.Branches);
    const view = branches?.views[0];
    expect(view?.label).toBe("List view");
    expect(view?.description).toBe("Displays branches as a list");
    expect(view?.pluginId).toBeUndefined();
  });
});
