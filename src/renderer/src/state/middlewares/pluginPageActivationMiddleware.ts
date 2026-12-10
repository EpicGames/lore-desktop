// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { type Middleware, type MiddlewareAPI } from "@reduxjs/toolkit";
import {
  getActiveOperation,
  setActiveOperation,
} from "@renderer/observability/activeOperations";
import { openOperation } from "@renderer/observability/operation";
import {
  startBranchExplorerReads,
  stopBranchExplorerReads,
} from "@renderer/plugins/domains/repository";
import {
  pluginPageKey,
  pluginPageKeyFromPath,
  setActivePluginPage,
  type PluginPageKey,
} from "@renderer/plugins/pluginPageActivation";
import {
  closeReadScope,
  openReadScope,
} from "@renderer/utils/loreReadCancellation";
import { LOCATION_CHANGE } from "redux-first-history";

import type { AppDispatch, RootState } from "../store";

// The graph is keep-alive, so it never unmounts and its reads outlive its
// page. Binding its read scope to page activation is the whole of the host's
// knowledge about this plugin.
export const BRANCH_EXPLORER_PAGE_KEY: PluginPageKey = pluginPageKey(
  "@lore/branch-explorer",
  "main"
);

// Publishes the active plugin page and opens/closes the read scopes bound to
// it. Runs on LOCATION_CHANGE, so a read the outgoing page still manages to
// start is refused by its closed scope rather than chased down afterwards.
export const pluginPageActivationMiddleware: Middleware = (
  storeApi: MiddlewareAPI<AppDispatch, RootState>
) => {
  let previousKey: PluginPageKey | null = null;
  let initialized = false;

  return (next) => (unknownAction) => {
    const action = unknownAction as { type: string };
    const result = next(unknownAction);

    if (action.type !== LOCATION_CHANGE) return result;

    const pathname = storeApi.getState().router.location?.pathname ?? "";
    const activeKey = pluginPageKeyFromPath(pathname);
    if (initialized && activeKey === previousKey) return result;
    // First location also closes, so the scope starts closed off the page.
    const leftExplorer =
      !initialized || previousKey === BRANCH_EXPLORER_PAGE_KEY;
    initialized = true;
    previousKey = activeKey;

    // Scope first, then publish: a listener that reads synchronously must see
    // the new scope state.
    if (activeKey === BRANCH_EXPLORER_PAGE_KEY) {
      openReadScope("branchExplorer");
      // Settled "ok" by the plugin repository domain once its reads go idle,
      // or when none has started within the first-read grace.
      const operation = openOperation("branchExplorer", "user");
      setActiveOperation("branchExplorer", operation);
      startBranchExplorerReads(operation);
    } else if (leftExplorer) {
      closeReadScope("branchExplorer");
      stopBranchExplorerReads();
      // A no-op once the reads went idle and settled it "ok".
      getActiveOperation("branchExplorer")?.settle("cancelled");
      setActiveOperation("branchExplorer", undefined);
    }

    setActivePluginPage(activeKey);

    return result;
  };
};
