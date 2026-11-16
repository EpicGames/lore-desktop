// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { setShowOrgAndPersonalSections } from "@renderer/state/slices/globalSlice";
import { setOrganizations } from "@renderer/state/slices/orgsSlice";

import { defineRendererDomain } from "./defineRendererDomain";

import type { RendererCommandHost } from "./defineRendererDomain";
import type {
  CommandInvocationContext,
  HostCommandImplsFor,
  OrgCommands,
} from "@lore-vcs/desktop-plugins-sdk";

export const org = defineRendererDomain({
  // Command-only — no data/events to expose (see contract/org.ts).
  data: {},
  events: {},

  commands: {
    "org.setOrganizations": (
      host: RendererCommandHost,
      args: { organizations: string[]; currentUserOrgName: string | null },
      ctx: CommandInvocationContext
    ) => {
      // Tags the supplying plugin so orgPluginLifecycleMiddleware can clear
      // this data if it deactivates.
      host.dispatch(
        setOrganizations({ ...args, supplyingPluginId: ctx.caller ?? null })
      );
      // Re-enables the dormant sidebar sections (see contract/org.ts).
      host.dispatch(setShowOrgAndPersonalSections(true));
    },
  } satisfies HostCommandImplsFor<OrgCommands>,
});
