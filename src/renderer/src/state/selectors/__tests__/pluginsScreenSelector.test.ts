// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import {
  selectPendingToggleIds,
  selectSelectedPlugin,
  selectVisiblePlugins,
} from "../pluginsScreenSelector";

import type { IPluginsScreenState } from "../../slices/pluginsScreenSlice";
import type { RootState } from "../../store";
import type { PluginRecord } from "@shared/plugins/pluginRecord";

function makeRecord(id: string, userDisabled = false): PluginRecord {
  return {
    id,
    version: "1.0.0",
    source: "user",
    userDisabled,
    phase: null,
    hasReadme: false,
    needsRestart: false,
  };
}

function makeState(partial: Partial<IPluginsScreenState>): RootState {
  return {
    pluginsScreen: {
      open: true,
      selectedId: null,
      hideDisabled: false,
      records: [],
      listStatus: "loaded",
      listError: null,
      recentlyInstalledIds: [],
      pendingToggleIds: [],
      install: { open: false, status: "idle", error: null },
      ...partial,
    },
  } as unknown as RootState;
}

const ALPHA = makeRecord("alpha");
const BETA = makeRecord("beta", true);
const GAMMA = makeRecord("gamma");

describe("selectVisiblePlugins", () => {
  it("returns the snapshot order untouched by default", () => {
    const state = makeState({ records: [ALPHA, BETA, GAMMA] });
    expect(selectVisiblePlugins(state)).toEqual([ALPHA, BETA, GAMMA]);
  });

  it("hides user-disabled plugins when hideDisabled is set", () => {
    const state = makeState({
      records: [ALPHA, BETA, GAMMA],
      hideDisabled: true,
    });
    expect(selectVisiblePlugins(state)).toEqual([ALPHA, GAMMA]);
  });

  it("pins recently installed plugins first, in install order", () => {
    const state = makeState({
      records: [ALPHA, BETA, GAMMA],
      recentlyInstalledIds: ["gamma", "beta"],
    });
    expect(selectVisiblePlugins(state)).toEqual([GAMMA, BETA, ALPHA]);
  });

  it("does not resurrect a pinned plugin that the filter removed", () => {
    const state = makeState({
      records: [ALPHA, BETA, GAMMA],
      hideDisabled: true,
      recentlyInstalledIds: ["beta", "gamma"],
    });
    expect(selectVisiblePlugins(state)).toEqual([GAMMA, ALPHA]);
  });

  it("ignores pinned ids that are no longer installed", () => {
    const state = makeState({
      records: [ALPHA],
      recentlyInstalledIds: ["ghost"],
    });
    expect(selectVisiblePlugins(state)).toEqual([ALPHA]);
  });
});

describe("selectPendingToggleIds", () => {
  it("returns the ids with a toggle in flight", () => {
    expect(selectPendingToggleIds(makeState({}))).toEqual([]);
    expect(
      selectPendingToggleIds(makeState({ pendingToggleIds: ["alpha"] }))
    ).toEqual(["alpha"]);
  });
});

describe("selectSelectedPlugin", () => {
  it("returns the selected record", () => {
    const state = makeState({ records: [ALPHA, GAMMA], selectedId: "gamma" });
    expect(selectSelectedPlugin(state)).toEqual(GAMMA);
  });

  it("returns undefined when nothing is selected", () => {
    const state = makeState({ records: [ALPHA], selectedId: null });
    expect(selectSelectedPlugin(state)).toBeUndefined();
  });

  it("returns undefined when the selection is not in the snapshot", () => {
    const state = makeState({ records: [ALPHA], selectedId: "ghost" });
    expect(selectSelectedPlugin(state)).toBeUndefined();
  });
});
