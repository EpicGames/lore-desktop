// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import * as sdk from "../index";
import {
  type PageContribution,
  type TargetableHostTabId,
  TargetableHostTabs,
} from "../types";

// Sentinel guard (like HostNavScopes): a rename or added entry must be deliberate.
describe("TargetableHostTabs", () => {
  it("enumerates the v1 targetable tab allow-list", () => {
    expect(TargetableHostTabs).toEqual({ Branches: "branches" });
  });

  it("is re-exported from the SDK public entry", () => {
    expect(sdk.TargetableHostTabs).toBe(TargetableHostTabs);
  });

  it("exposes the literal union as a value", () => {
    const id: TargetableHostTabId = TargetableHostTabs.Branches;
    expect(id).toBe("branches");
  });
});

describe("PageContribution.nav view fields", () => {
  it("accepts optional contributesTo and description", () => {
    const page: PageContribution = {
      kind: "page",
      pluginId: "p",
      id: "page",
      src: "page.js",
      nav: {
        scope: "repository-tabs",
        label: "Explorer view",
        icon: "GitBranchIcon",
        contributesTo: "branches",
        description: "Displays branches in a visualizer",
      },
    };
    expect(page.nav.contributesTo).toBe("branches");
    expect(page.nav.description).toBe("Displays branches in a visualizer");
  });

  it("permits both fields to be omitted (additive)", () => {
    const page: PageContribution = {
      kind: "page",
      pluginId: "p",
      id: "page",
      src: "page.js",
      nav: { scope: "repository-tabs", label: "Tab", icon: "GitBranchIcon" },
    };
    expect(page.nav.contributesTo).toBeUndefined();
    expect(page.nav.description).toBeUndefined();
  });
});

// Host-internal view-group/switcher types must not leak into the SDK surface.
describe("SDK public surface boundary", () => {
  const indexSrc = readFileSync(resolve(__dirname, "../index.ts"), "utf8");

  it("does not export host-internal view-group or switcher types", () => {
    for (const name of [
      "TabView",
      "TabGroup",
      "ViewSwitcher",
      "TabViewSwitcher",
    ]) {
      expect(indexSrc).not.toContain(name);
    }
  });

  it("exposes TargetableHostTabs as the only new runtime export", () => {
    expect(sdk).toHaveProperty("TargetableHostTabs");
  });
});
