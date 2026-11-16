// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Renderer-side "workspace" domain. See
// packages/plugin-sdk/src/contract/workspace.ts for the contract.
//
// `workspace.view`'s kind reuses the `hasActiveView` signal — the
// same "something is excluded" read the toolbar pill uses, not a `named`
// view; no mechanism tracks name/rules yet. `workspace.viewChanged` stays
// inert: a scan can flip that signal without an actual switch, so it isn't
// a safe trigger for this event.
//
// `workspace.requestView` only records the request
// (workspaceViewRequestSlice); it never switches the view itself.
// WorkspaceViewRequestModalConnected — globally mounted, since this can be
// called from any page — is what opens RepositoryViewModalConnected prefilled.

import { createSelector } from "@reduxjs/toolkit";
import { currentRevisionSelector } from "@renderer/state/selectors/currentRevisionSelector";
import {
  lastLoadedRepositoryHasActiveViewSelector,
  lastLoadedRepositoryRepositoryPathSelector,
} from "@renderer/state/selectors/lastLoadedRepositorySelector";
import { requestWorkspaceView } from "@renderer/state/slices/workspaceViewRequestSlice";

import { defineRendererDomain } from "./defineRendererDomain";

import type { RendererEventBinding } from "./bindings";
import type { RendererCommandHost } from "./defineRendererDomain";
import type {
  CommandInvocationContext,
  DataImplsFor,
  EventBindingsFor,
  HostCommandImplsFor,
  WorkspaceCommands,
  WorkspaceData,
  WorkspaceEvents,
} from "@lore-vcs/desktop-plugins-sdk";

// ---------------------------------------------------------------------------
// Data selector — current view
// ---------------------------------------------------------------------------

const selectWorkspaceView = createSelector(
  [lastLoadedRepositoryHasActiveViewSelector, currentRevisionSelector],
  (hasActiveView, revision): WorkspaceData["workspace.view"] => ({
    kind: hasActiveView ? "custom" : "whole",
    // name/rules aren't tracked yet.
    name: null,
    rules: [],
    revision,
  })
);

// ---------------------------------------------------------------------------
// Event binding — view changed
// ---------------------------------------------------------------------------

const workspaceViewChangedBinding: RendererEventBinding<
  WorkspaceEvents["workspace.viewChanged"]
> = {
  $kind: "binding",
  $type: undefined as unknown as WorkspaceEvents["workspace.viewChanged"],
  handle() {
    return { payloads: [] };
  },
};

export const workspace = defineRendererDomain({
  data: {
    "workspace.view": selectWorkspaceView,
  } satisfies DataImplsFor<WorkspaceData>,

  events: {
    "workspace.viewChanged": workspaceViewChangedBinding,
  } satisfies EventBindingsFor<WorkspaceEvents>,

  commands: {
    "workspace.requestView": (
      host: RendererCommandHost,
      args: { viewFile: string },
      ctx: CommandInvocationContext
    ) => {
      const viewFile = args?.viewFile;
      if (!viewFile || typeof viewFile !== "string") {
        throw new Error(
          'workspace.requestView requires a non-empty "viewFile" string'
        );
      }
      // Matched later by bare name only, so a separator or ".." could
      // never resolve; reject it here instead of a round-trip "not found".
      if (
        viewFile.includes("/") ||
        viewFile.includes("\\") ||
        viewFile.includes("..")
      ) {
        throw new Error(
          'workspace.requestView\'s "viewFile" must be a bare file name, not a path'
        );
      }
      // Reject, don't stamp undefined — the repo entry and hash land
      // together on load, so a path-less request would go stale the
      // instant it was ready to load.
      const repositoryPath = lastLoadedRepositoryRepositoryPathSelector(
        host.getState()
      );
      if (!repositoryPath) {
        throw new Error("workspace.requestView requires a loaded repository");
      }
      // ctx.caller is policy-grade, not proof-grade (same caveat as
      // org.setOrganizations' supplyingPluginId) — good enough for a
      // confirmation banner's "<plugin> asks to..." label, not a security
      // boundary.
      host.dispatch(
        requestWorkspaceView({
          pluginId: ctx.caller ?? "unknown-plugin",
          viewFile,
          repositoryPath,
        })
      );
    },
  } satisfies HostCommandImplsFor<WorkspaceCommands>,
});
