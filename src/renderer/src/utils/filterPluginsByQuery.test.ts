// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { filterPluginsByQuery } from "./filterPluginsByQuery";

import type { PluginRecord } from "@shared/plugins/pluginRecord";

function plugin(id: string, description?: string): PluginRecord {
  return {
    id,
    description,
    version: "1.0.0",
    source: "user",
    userDisabled: false,
    phase: "active",
    hasReadme: false,
    needsRestart: false,
  };
}

const plugins = [
  plugin("branch-visualizer", "Draws the branch graph"),
  plugin("Linter", "Static checks on commit"),
  plugin("deploy-tool"),
  plugin("notes", "Branch notes and reminders"),
];

const ids = (result: PluginRecord[]) => result.map((p) => p.id);

describe("filterPluginsByQuery", () => {
  it("returns the same array for an empty or whitespace-only query", () => {
    expect(filterPluginsByQuery(plugins, "")).toBe(plugins);
    expect(filterPluginsByQuery(plugins, "   ")).toBe(plugins);
  });

  it("matches the id case-insensitively anywhere in the string", () => {
    expect(ids(filterPluginsByQuery(plugins, "LINT"))).toEqual(["Linter"]);
    expect(ids(filterPluginsByQuery(plugins, "tool"))).toEqual(["deploy-tool"]);
  });

  it("matches the description as well as the id", () => {
    expect(ids(filterPluginsByQuery(plugins, "branch"))).toEqual([
      "branch-visualizer",
      "notes",
    ]);
    expect(ids(filterPluginsByQuery(plugins, "commit"))).toEqual(["Linter"]);
  });

  it("ignores surrounding whitespace in the query", () => {
    expect(ids(filterPluginsByQuery(plugins, "  notes "))).toEqual(["notes"]);
  });

  it("copes with plugins that have no description", () => {
    expect(ids(filterPluginsByQuery(plugins, "reminders"))).toEqual(["notes"]);
    expect(filterPluginsByQuery(plugins, "zzz")).toEqual([]);
  });

  it("preserves the incoming order", () => {
    expect(ids(filterPluginsByQuery(plugins, "e"))).toEqual([
      "branch-visualizer",
      "Linter",
      "deploy-tool",
      "notes",
    ]);
  });
});
