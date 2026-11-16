// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  contributionRegistry,
  __resetContributionRegistryForTests,
} from "../../../plugins/contributionRegistry";
import {
  buildTabGroups,
  lookupPluginPage,
  type RepositoryTabsSelectorArgs,
} from "../repositoryTabsSelector";

import type { PageNav } from "@lore-vcs/desktop-plugins-sdk";

function baseArgs(
  overrides: Partial<RepositoryTabsSelectorArgs> = {}
): RepositoryTabsSelectorArgs {
  return {
    repoId: "repo-1",
    branchName: "main",
    fileBrowserIcon: null,
    revisionsIcon: null,
    branchesIcon: null,
    fileBrowserLabel: "Files",
    revisionsLabel: "Revisions",
    branchesLabel: "Branches",
    fileBrowserPath: "/repository/repo-1/files-browser/tree/main/",
    revisionsPath: "/repository/repo-1/revisions",
    branchesPath: "/repository/repo-1/branches",
    branchesViewLabel: "List view",
    branchesViewDescription: "Displays branches as a list",
    resolveIcon: (name) => (name ? `icon:${name}` : null),
    ...overrides,
  };
}

function providePage(pluginId: string, pageId: string, nav: PageNav): void {
  contributionRegistry.provide(`page:${pageId}`, {
    pluginId,
    component: () => null,
    mode: "page",
    nav,
    pageId,
  });
}

beforeEach(() => {
  __resetContributionRegistryForTests();
});

afterEach(() => {
  __resetContributionRegistryForTests();
});

describe("buildTabGroups (was selectRepositoryTabs)", () => {
  it("returns three single-view built-in groups in declared order when no plugin pages exist", () => {
    const pages = contributionRegistry.getPages("repository-tabs");
    const groups = buildTabGroups(pages, {}, baseArgs());

    expect(groups.map((g) => g.id)).toEqual([
      "file-browser",
      "revisions",
      "branches",
    ]);
    for (const group of groups) {
      expect(group.views).toHaveLength(1);
      expect(group.scope).toBe("repository-tabs");
      expect(group.views[0].pluginId).toBeUndefined();
    }
  });

  it("appends a no-contributesTo plugin page as its own standalone group", () => {
    providePage("@urc/demo", "foo", {
      scope: "repository-tabs",
      label: "@urc/demo:foo",
      icon: "FileIcon",
      priority: 50,
    });

    const pages = contributionRegistry.getPages("repository-tabs");
    const groups = buildTabGroups(pages, {}, baseArgs());
    expect(groups).toHaveLength(4);
    const standalone = groups[3];
    expect(standalone.id).toBe("@urc/demo::foo");
    expect(standalone.label).toBe("@urc/demo:foo");
    expect(standalone.views).toHaveLength(1);
    expect(standalone.views[0].pluginId).toBe("@urc/demo");
    expect(standalone.views[0].path).toBe(
      "/repository/repo-1/page/%40urc%2Fdemo/foo"
    );
  });

  it("interleaves a standalone plugin group (priority 15) between built-ins", () => {
    providePage("@urc/demo", "foo", {
      scope: "repository-tabs",
      label: "@urc/demo:foo",
      icon: "FileIcon",
      priority: 15,
    });

    const pages = contributionRegistry.getPages("repository-tabs");
    const groups = buildTabGroups(pages, {}, baseArgs());
    expect(groups.map((g) => g.id)).toEqual([
      "file-browser",
      "@urc/demo::foo",
      "revisions",
      "branches",
    ]);
  });

  it("attaches a contributesTo:branches page as a second view on the branches group, not a standalone group", () => {
    providePage("@urc/explorer", "graph", {
      scope: "repository-tabs",
      label: "@urc/explorer:graph",
      icon: "FileIcon",
      priority: 35,
      contributesTo: "branches",
    });

    const pages = contributionRegistry.getPages("repository-tabs");
    const groups = buildTabGroups(pages, {}, baseArgs());
    // No new standalone group — still three groups.
    expect(groups.map((g) => g.id)).toEqual([
      "file-browser",
      "revisions",
      "branches",
    ]);
    const branches = groups.find((g) => g.id === "branches");
    expect(branches?.views).toHaveLength(2);
    // Built-in view first, then the plugin view.
    expect(branches?.views[0].pluginId).toBeUndefined();
    expect(branches?.views[0].label).toBe("List view");
    expect(branches?.views[1].pluginId).toBe("@urc/explorer");
    expect(branches?.views[1].id).toBe("@urc/explorer::graph");
    expect(branches?.views[1].path).toBe(
      "/repository/repo-1/page/%40urc%2Fexplorer/graph"
    );
  });

  it("places a defaultView:true contribution first, pushing the built-in into the switcher", () => {
    providePage("@urc/explorer", "graph", {
      scope: "repository-tabs",
      label: "@urc/explorer:graph",
      icon: "FileIcon",
      priority: 35,
      contributesTo: "branches",
      defaultView: true,
    });

    const pages = contributionRegistry.getPages("repository-tabs");
    const branches = buildTabGroups(pages, {}, baseArgs()).find(
      (g) => g.id === "branches"
    );
    expect(branches?.views).toHaveLength(2);
    expect(branches?.views[0].pluginId).toBe("@urc/explorer");
    expect(branches?.views[1].pluginId).toBeUndefined();
    expect(branches?.views[1].label).toBe("List view");
  });

  it("orders two plugin views on branches by built-in -> priority -> pluginId", () => {
    providePage("@urc/beta", "b", {
      scope: "repository-tabs",
      label: "@urc/beta:b",
      icon: "FileIcon",
      priority: 35,
      contributesTo: "branches",
    });
    providePage("@urc/alpha", "a", {
      scope: "repository-tabs",
      label: "@urc/alpha:a",
      icon: "FileIcon",
      priority: 35,
      contributesTo: "branches",
    });

    const pages = contributionRegistry.getPages("repository-tabs");
    const branches = buildTabGroups(pages, {}, baseArgs()).find(
      (g) => g.id === "branches"
    );
    expect(branches?.views.map((v) => v.pluginId)).toEqual([
      undefined,
      "@urc/alpha",
      "@urc/beta",
    ]);
  });

  it("tiebreaks two standalone plugin groups at the same priority by pluginId", () => {
    providePage("@urc/beta", "x", {
      scope: "repository-tabs",
      label: "@urc/beta:x",
      icon: "FileIcon",
      priority: 50,
    });
    providePage("@urc/alpha", "y", {
      scope: "repository-tabs",
      label: "@urc/alpha:y",
      icon: "FileIcon",
      priority: 50,
    });

    const pages = contributionRegistry.getPages("repository-tabs");
    const groups = buildTabGroups(pages, {}, baseArgs());
    const pluginGroups = groups.filter((g) => g.views[0].pluginId);
    expect(pluginGroups.map((g) => g.views[0].pluginId)).toEqual([
      "@urc/alpha",
      "@urc/beta",
    ]);
  });

  it("removes a standalone plugin group when its contributions are disposed", () => {
    const disposable = contributionRegistry.provide("page:foo", {
      pluginId: "@urc/demo",
      component: () => null,
      mode: "page",
      nav: {
        scope: "repository-tabs",
        label: "@urc/demo:foo",
        icon: "FileIcon",
        priority: 50,
      },
      pageId: "foo",
    });

    let pages = contributionRegistry.getPages("repository-tabs");
    expect(buildTabGroups(pages, {}, baseArgs())).toHaveLength(4);

    disposable.dispose();

    pages = contributionRegistry.getPages("repository-tabs");
    const after = buildTabGroups(pages, {}, baseArgs());
    expect(after).toHaveLength(3);
    expect(after.every((g) => !g.views[0].pluginId)).toBe(true);
  });

  it("resolves standalone plugin group icons via the injected resolver, passing the owning pluginId", () => {
    providePage("@urc/demo", "foo", {
      scope: "repository-tabs",
      label: "@urc/demo:foo",
      icon: "FileIcon",
      priority: 50,
    });

    const pages = contributionRegistry.getPages("repository-tabs");
    const groups = buildTabGroups(
      pages,
      {},
      baseArgs({
        resolveIcon: (name, pluginId) =>
          `resolved:${pluginId}:${name ?? "none"}`,
      })
    );
    const group = groups.find((g) => g.views[0].pluginId === "@urc/demo");
    expect(group?.icon).toBe("resolved:@urc/demo:FileIcon");
  });

  it("threads trust onto a plugin view from the trust map", () => {
    providePage("@user/unsigned", "foo", {
      scope: "repository-tabs",
      label: "@user/unsigned:foo",
      icon: "FileIcon",
      priority: 50,
    });

    const pages = contributionRegistry.getPages("repository-tabs");
    const groups = buildTabGroups(
      pages,
      { "@user/unsigned": "unsigned" },
      baseArgs()
    );
    const view = groups
      .flatMap((g) => g.views)
      .find((v) => v.pluginId === "@user/unsigned");
    expect(view?.trust).toBe("unsigned");
  });

  it("defaults a plugin view trust to 'verified' when trust map has no entry", () => {
    providePage("@urc/demo", "foo", {
      scope: "repository-tabs",
      label: "@urc/demo:foo",
      icon: "FileIcon",
      priority: 50,
    });

    const pages = contributionRegistry.getPages("repository-tabs");
    const groups = buildTabGroups(pages, {}, baseArgs());
    const view = groups
      .flatMap((g) => g.views)
      .find((v) => v.pluginId === "@urc/demo");
    expect(view?.trust).toBe("verified");
  });
});

describe("lookupPluginPage", () => {
  it("returns the page entry for a known pluginId/pageId pair", () => {
    providePage("@urc/demo", "foo", {
      scope: "repository-tabs",
      label: "@urc/demo:foo",
      icon: "FileIcon",
      priority: 50,
    });

    const result = lookupPluginPage("@urc/demo", "foo");
    expect(result).toBeDefined();
    expect(result?.pluginId).toBe("@urc/demo");
    expect(result?.pageId).toBe("foo");
    expect(result?.nav?.label).toBe("@urc/demo:foo");
  });

  it("returns undefined for an unknown pluginId/pageId pair", () => {
    const result = lookupPluginPage("@urc/nonexistent", "foo");
    expect(result).toBeUndefined();
  });
});
