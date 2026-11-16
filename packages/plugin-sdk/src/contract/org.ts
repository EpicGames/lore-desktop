// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Authored host contract for the "org" domain. The command is renderer-side
// (src/renderer/src/plugins/domains/org.ts): it mutates globalSlice's
// showOrgAndPersonalSections and orgsSlice's org data, both renderer-only.
//
// Command-only (plugin → host), not data (host → plugin) — the host has no
// org/identity information of its own to publish. The Organizations/Personal
// sidebar sections and their filters already exist (RepositoriesSidebar.tsx,
// repositoriesShared.ts) but render nothing until this command supplies
// data: they were hidden, not removed, so a plugin could re-enable them
// (ref 21919). The plugin is expected to source organizations and
// currentUserOrgName from an authed remote (authv2); the contract has no
// opinion on where the data came from.

export interface OrgCommands {
  // Supplies the signed-in user's organizations and re-enables the
  // Organizations/Personal sidebar sections (and the create-repository
  // form's org dropdown) with that data. Idempotent: calling again with a
  // fresh list replaces the previous one. Never called → the sections stay
  // hidden, which is the OSS build's default (no org plugin installed).
  "org.setOrganizations": {
    args: {
      // Every organization the signed-in user can see repositories under.
      // Drives the sidebar's per-org accordion entries and the
      // create-repository form's org dropdown options.
      readonly organizations: string[];
      // The signed-in user's own org name, compared against each
      // repository's orgName/creatorUsername to resolve the "Personal"
      // grouping (see repositoriesShared.ts). Null if the authed remote
      // has no org for this user.
      readonly currentUserOrgName: string | null;
    };
    result: void;
  };
}
