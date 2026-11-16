// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Built-in tabs for the repository-tabs navigation scope: File Browser,
// Revisions, Branches. Each is a view-group with a stable priority (10, 20,
// 30) shared with plugin page contributions — plugins land after the
// built-ins with priority 40+, or interleave using the gaps (e.g. 15).
//
// The distinct non-zero priorities also mean the priority->sequence->
// pluginId tiebreak never compares built-ins by sequence.

import { TargetableHostTabs } from "@lore-vcs/desktop-plugins-sdk";

import type {
  HostNavScopeName,
  PluginTrust,
} from "@lore-vcs/desktop-plugins-sdk";
import type { ReactNode } from "react";

// One selectable view within a tab. Built-in default views have no pluginId.
export interface TabView {
  readonly id: string;
  readonly label: string;
  readonly description?: string;
  readonly path: string;
  readonly pluginId?: string;
  readonly trust?: PluginTrust;
  readonly priority?: number;
  // Contributed view that opts to be its tab's default (rendered first).
  readonly defaultView?: boolean;
}

// A tab plus its ordered views; one view renders a plain tab, 2+ a switcher.
export interface TabGroup {
  readonly id: string;
  readonly label: string;
  readonly icon?: ReactNode;
  readonly priority?: number;
  readonly scope: HostNavScopeName;
  readonly views: readonly TabView[];
}

export interface BuiltInTabsInput {
  readonly repoId: string;
  readonly branchName: string;
  // EDS icon nodes passed in by the consumer. The built-ins module is
  // framework-agnostic at the tab-data level; the React imports live in
  // the caller to avoid forcing @epicgames/eds-react into the bundle for any
  // consumer that just needs the tab shape.
  readonly fileBrowserIcon: ReactNode;
  readonly revisionsIcon: ReactNode;
  readonly branchesIcon: ReactNode;
  readonly fileBrowserLabel: string;
  readonly revisionsLabel: string;
  readonly branchesLabel: string;
  readonly fileBrowserPath: string;
  readonly revisionsPath: string;
  readonly branchesPath: string;
  // Only Branches is targetable in v1, so only its built-in view needs a
  // switcher label/description (the group label stays `branchesLabel`).
  readonly branchesViewLabel: string;
  readonly branchesViewDescription: string;
}

// Priority constants exposed as named exports so tests and plugin authors
// can reference them instead of hardcoding magic numbers. The 10-step
// spacing between built-ins leaves room for future built-ins without
// bumping existing values and breaking plugin-declared priorities.
export const BUILT_IN_TAB_PRIORITIES = {
  FileBrowser: 10,
  Revisions: 20,
  Branches: 30,
} as const;

// Built-in tabs as single-view groups; the selector appends plugin views.
export function buildBuiltInGroups(
  input: BuiltInTabsInput
): readonly TabGroup[] {
  return [
    {
      id: "file-browser",
      label: input.fileBrowserLabel,
      icon: input.fileBrowserIcon,
      priority: BUILT_IN_TAB_PRIORITIES.FileBrowser,
      scope: "repository-tabs",
      views: [
        {
          id: "file-browser",
          label: input.fileBrowserLabel,
          path: input.fileBrowserPath,
        },
      ],
    },
    {
      id: "revisions",
      label: input.revisionsLabel,
      icon: input.revisionsIcon,
      priority: BUILT_IN_TAB_PRIORITIES.Revisions,
      scope: "repository-tabs",
      views: [
        {
          id: "revisions",
          label: input.revisionsLabel,
          path: input.revisionsPath,
        },
      ],
    },
    {
      id: TargetableHostTabs.Branches,
      label: input.branchesLabel,
      icon: input.branchesIcon,
      priority: BUILT_IN_TAB_PRIORITIES.Branches,
      scope: "repository-tabs",
      views: [
        {
          id: TargetableHostTabs.Branches,
          label: input.branchesViewLabel,
          description: input.branchesViewDescription,
          path: input.branchesPath,
        },
      ],
    },
  ];
}
