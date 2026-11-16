// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { sliceTester } from "@renderer/utils/sliceTester";

import reducer, {
  clearOrganizations,
  initialState,
  setOrganizations,
} from "./orgsSlice";

describe("orgsSlice", () => {
  const test = sliceTester(reducer);

  it("defaults to null organizations (plugin has never reported) and no current-user org", () => {
    expect(initialState).toEqual({
      organizations: null,
      currentUserOrgName: null,
      supplyingPluginId: null,
    });
  });

  it("accepts an empty organizations list as a reported value, distinct from null", () => {
    test(
      initialState,
      setOrganizations({
        organizations: [],
        currentUserOrgName: null,
        supplyingPluginId: "@acme/org-plugin",
      }),
      {
        organizations: [],
        currentUserOrgName: null,
        supplyingPluginId: "@acme/org-plugin",
      }
    );
  });

  it("replaces organizations, currentUserOrgName, and supplyingPluginId when setOrganizations is dispatched", () => {
    test(
      initialState,
      setOrganizations({
        organizations: ["epic", "acme"],
        currentUserOrgName: "epic",
        supplyingPluginId: "@acme/org-plugin",
      }),
      {
        organizations: ["epic", "acme"],
        currentUserOrgName: "epic",
        supplyingPluginId: "@acme/org-plugin",
      }
    );
  });

  it("replaces a previous list rather than merging with it", () => {
    const populated = {
      organizations: ["epic"],
      currentUserOrgName: "epic",
      supplyingPluginId: "@acme/org-plugin",
    };
    test(
      populated,
      setOrganizations({
        organizations: [],
        currentUserOrgName: null,
        supplyingPluginId: "@acme/org-plugin",
      }),
      {
        organizations: [],
        currentUserOrgName: null,
        supplyingPluginId: "@acme/org-plugin",
      }
    );
  });

  it("resets to no-plugin defaults when clearOrganizations is dispatched", () => {
    const populated = {
      organizations: ["epic"],
      currentUserOrgName: "epic",
      supplyingPluginId: "@acme/org-plugin",
    };
    test(populated, clearOrganizations(), {
      organizations: null,
      currentUserOrgName: null,
      supplyingPluginId: null,
    });
  });
});
