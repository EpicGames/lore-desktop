// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { sliceTester } from "@renderer/utils/sliceTester";

import reducer, {
  clearWorkspaceViewRequest,
  initialState,
  requestWorkspaceView,
} from "./workspaceViewRequestSlice";

describe("workspaceViewRequestSlice", () => {
  const test = sliceTester(reducer);

  it("starts with no pending request", () => {
    expect(initialState).toEqual({ pending: null });
  });

  it("requestWorkspaceView records the requesting plugin, view file and repository", () => {
    test(
      initialState,
      requestWorkspaceView({
        pluginId: "@lore/branch-explorer",
        viewFile: "LoreViews/weapons.view",
        repositoryPath: "/repos/fortnite-a",
      }),
      {
        pending: {
          pluginId: "@lore/branch-explorer",
          viewFile: "LoreViews/weapons.view",
          repositoryPath: "/repos/fortnite-a",
        },
      }
    );
  });

  it("a second request replaces the first", () => {
    const withFirst = {
      pending: {
        pluginId: "plugin-a",
        viewFile: "a.view",
        repositoryPath: "/repos/fortnite-a",
      },
    };
    test(
      withFirst,
      requestWorkspaceView({
        pluginId: "plugin-b",
        viewFile: "b.view",
        repositoryPath: "/repos/fortnite-a",
      }),
      {
        pending: {
          pluginId: "plugin-b",
          viewFile: "b.view",
          repositoryPath: "/repos/fortnite-a",
        },
      }
    );
  });

  it("clearWorkspaceViewRequest resets to no pending request", () => {
    const withPending = {
      pending: {
        pluginId: "plugin-a",
        viewFile: "a.view",
        repositoryPath: "/repos/fortnite-a",
      },
    };
    test(withPending, clearWorkspaceViewRequest(), { pending: null });
  });
});
