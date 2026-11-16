// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import reducer, { initialState } from "../pluginContributionsSlice";

describe("pluginContributionsSlice", () => {
  // Trust map populated from the runtime's PLUGIN_ACTIVATED /
  // PLUGIN_DEACTIVATED string-typed actions. The slice listens via
  // extraReducers matchers (the runtime dispatches plain objects, not
  // createSlice actions, so we can't use builder.addCase).
  it("populates trustByPluginId on PLUGIN_ACTIVATED action", () => {
    const next = reducer(initialState, {
      type: "plugins/activated",
      payload: {
        pluginId: "@user/unsigned-plugin",
        trust: "unsigned",
      },
    } as unknown as Parameters<typeof reducer>[1]);

    expect(next.trustByPluginId).toEqual({
      "@user/unsigned-plugin": "unsigned",
    });
  });

  it("overwrites trust on re-activation (e.g. dev rebuild)", () => {
    const after1 = reducer(initialState, {
      type: "plugins/activated",
      payload: { pluginId: "@x/p", trust: "unsigned" },
    } as unknown as Parameters<typeof reducer>[1]);
    const after2 = reducer(after1, {
      type: "plugins/activated",
      payload: { pluginId: "@x/p", trust: "verified" },
    } as unknown as Parameters<typeof reducer>[1]);

    expect(after2.trustByPluginId).toEqual({ "@x/p": "verified" });
  });

  it("clears trust on PLUGIN_DEACTIVATED action", () => {
    const after1 = reducer(initialState, {
      type: "plugins/activated",
      payload: { pluginId: "@x/p", trust: "unsigned" },
    } as unknown as Parameters<typeof reducer>[1]);
    const after2 = reducer(after1, {
      type: "plugins/deactivated",
      payload: { pluginId: "@x/p" },
    } as unknown as Parameters<typeof reducer>[1]);

    expect(after2.trustByPluginId).toEqual({});
  });
});
